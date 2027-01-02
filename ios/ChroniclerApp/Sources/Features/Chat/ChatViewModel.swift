import Foundation
import Observation
import UIKit

@Observable
@MainActor
final class ChatViewModel {
    var session: SessionMeta
    var turns: [ChatTurn] = []
    var isLoading: Bool = false
    var isGenerating: Bool = false
    var statusPhase: String?
    var streamingTurnId: String?
    var streamingText: String = ""
    var streamingThinking: String = ""
    var toolNotes: [String] = []
    var errorMessage: String?

    var draftText: String = ""
    var isOocMode: Bool = false
    var pendingAttachments: [PendingImageAttachment] = []
    var isUploadingImage: Bool = false

    struct PendingImageAttachment: Identifiable {
        let id: String // SHA-256 on server
        let thumbnail: UIImage
    }

    private var streamTask: Task<Void, Never>?
    private var deltaBuffer: String = ""
    private var flushTask: Task<Void, Never>?

    init(session: SessionMeta) {
        self.session = session
    }

    var statusLabel: String? {
        switch statusPhase {
        case "retrieving_memory": return "正在检索长期记忆…"
        case "composing": return "正在组装上下文…"
        case "generating": return "正在回复…"
        case "writing_memory": return "正在写入记忆…"
        default: return isGenerating ? "生成中…" : nil
        }
    }

    func load(using appState: AppState) async {
        guard let client = appState.client else { return }
        isLoading = true
        defer { isLoading = false }
        do {
            let res = try await client.getTurns(sessionId: session.id)
            self.session = res.session
            self.turns = res.turns
            if !self.isGenerating && res.generating {
                self.statusPhase = "generating"
            }
            appState.upsertSession(res.session)
        } catch {
            self.errorMessage = error.localizedDescription
        }
    }

    func syncAfterForeground(using appState: AppState) async {
        guard let client = appState.client else { return }
        // If a stream was dropped while iPhone locked, pull the completed turns from server
        if streamTask == nil || !isGenerating {
            if let res = try? await client.getTurns(sessionId: session.id) {
                self.session = res.session
                self.turns = res.turns
                appState.upsertSession(res.session)
                if !res.generating {
                    self.isGenerating = false
                    self.streamingTurnId = nil
                    self.streamingText = ""
                    self.statusPhase = nil
                }
            }
        }
    }

    func uploadImage(_ image: UIImage, using appState: AppState) async {
        guard let client = appState.client else { return }
        guard let jpeg = ImageCompressor.compressJPEG(image) else {
            errorMessage = "图片压缩失败"
            return
        }
        isUploadingImage = true
        defer { isUploadingImage = false }
        do {
            let res = try await client.uploadAttachment(data: jpeg, mimeType: "image/jpeg")
            pendingAttachments.append(PendingImageAttachment(id: res.id, thumbnail: image))
            Haptics.light()
        } catch {
            errorMessage = error.localizedDescription
            Haptics.error()
        }
    }

    func removePendingAttachment(id: String) {
        pendingAttachments.removeAll { $0.id == id }
    }

    func send(using appState: AppState) {
        let text = draftText.trimmingCharacters(in: .whitespacesAndNewlines)
        let attIds = pendingAttachments.map(\.id)
        guard !text.isEmpty || !attIds.isEmpty else { return }

        let ooc = isOocMode
        draftText = ""
        pendingAttachments = []
        isOocMode = false
        Haptics.light()

        startStream(
            using: appState,
            mode: "send",
            content: text,
            attachmentIds: attIds,
            targetTurnId: nil,
            ooc: ooc
        )
    }

    func regenerate(turn: ChatTurn, using appState: AppState) {
        Haptics.light()
        startStream(
            using: appState,
            mode: "regenerate",
            content: nil,
            attachmentIds: nil,
            targetTurnId: turn.id,
            ooc: false
        )
    }

    func continueTurn(_ turn: ChatTurn, using appState: AppState) {
        Haptics.light()
        startStream(
            using: appState,
            mode: "continue",
            content: nil,
            attachmentIds: nil,
            targetTurnId: turn.id,
            ooc: false
        )
    }

    func stop(using appState: AppState) {
        guard let client = appState.client else { return }
        Haptics.light()
        Task {
            _ = try? await client.abortGeneration(sessionId: session.id)
        }
    }

    func switchSwipe(turn: ChatTurn, delta: Int, using appState: AppState) async {
        guard let client = appState.client else { return }
        let count = turn.swipeCount
        guard count > 1 else { return }
        let nextIdx = max(0, min(count - 1, turn.effectiveSwipeIndex + delta))
        guard nextIdx != turn.effectiveSwipeIndex else { return }
        Haptics.light()
        do {
            let res = try await client.updateTurn(sessionId: session.id, turnId: turn.id, swipeIndex: nextIdx)
            replaceTurn(res.turn)
            self.session = res.session
            appState.upsertSession(res.session)
        } catch {
            self.errorMessage = error.localizedDescription
        }
    }

    func editTurn(_ turn: ChatTurn, newContent: String, using appState: AppState) async {
        guard let client = appState.client else { return }
        do {
            let res = try await client.updateTurn(sessionId: session.id, turnId: turn.id, content: newContent)
            replaceTurn(res.turn)
            self.session = res.session
            appState.upsertSession(res.session)
            Haptics.success()
        } catch {
            self.errorMessage = error.localizedDescription
        }
    }

    func deleteTurn(_ turn: ChatTurn, truncateAfter: Bool, using appState: AppState) async {
        guard let client = appState.client else { return }
        do {
            let res = try await client.deleteTurn(sessionId: session.id, turnId: turn.id, truncateAfter: truncateAfter)
            if truncateAfter, let idx = turns.firstIndex(where: { $0.id == turn.id }) {
                turns = Array(turns.prefix(idx))
            } else {
                turns.removeAll { $0.id == turn.id }
            }
            self.session = res.session
            appState.upsertSession(res.session)
            Haptics.light()
        } catch {
            self.errorMessage = error.localizedDescription
        }
    }

    private func replaceTurn(_ updated: ChatTurn) {
        if let idx = turns.firstIndex(where: { $0.id == updated.id }) {
            turns[idx] = updated
        } else {
            turns.append(updated)
        }
    }

    private func startStream(
        using appState: AppState,
        mode: String,
        content: String?,
        attachmentIds: [String]?,
        targetTurnId: String?,
        ooc: Bool
    ) {
        guard let client = appState.client else { return }
        streamTask?.cancel()
        flushTask?.cancel()
        deltaBuffer = ""

        isGenerating = true
        errorMessage = nil
        statusPhase = "retrieving_memory"
        streamingThinking = ""
        toolNotes = []
        if mode == "continue", let targetTurnId, let existing = turns.first(where: { $0.id == targetTurnId }) {
            streamingText = existing.content
            streamingTurnId = targetTurnId
        } else {
            streamingText = ""
            streamingTurnId = targetTurnId
        }

        let currentSessionId = session.id
        var gotFirstDelta = false

        streamTask = Task { [weak self] in
            guard let self else { return }
            do {
                let stream = client.sse.streamMessage(
                    sessionId: currentSessionId,
                    mode: mode,
                    content: content,
                    attachmentIds: attachmentIds,
                    targetTurnId: targetTurnId,
                    ooc: ooc
                )
                for try await event in stream {
                    if Task.isCancelled { break }
                    switch event {
                    case .turnCreated(let userTurn, let assistantTurnId):
                        if let userTurn, !self.turns.contains(where: { $0.id == userTurn.id }) {
                            self.turns.append(userTurn)
                        }
                        self.streamingTurnId = assistantTurnId

                    case .status(let phase):
                        self.statusPhase = phase

                    case .thinking(let chunk):
                        self.streamingThinking += chunk

                    case .delta(let chunk):
                        if !gotFirstDelta {
                            gotFirstDelta = true
                            Haptics.light()
                        }
                        self.enqueueDelta(chunk)

                    case .tool(let name, _, let summary):
                        let desc = summary.map { "\(name): \($0)" } ?? name
                        self.toolNotes.append(desc)

                    case .done(let assistantTurn, let updatedSession):
                        self.flushBufferImmediately()
                        self.replaceTurn(assistantTurn)
                        self.session = updatedSession
                        appState.upsertSession(updatedSession)
                        self.finishStreaming()

                    case .error(let code, let message):
                        self.flushBufferImmediately()
                        if code != "ABORTED" {
                            self.errorMessage = message
                            Haptics.error()
                        }
                        // Refresh authoritative state from server
                        await self.load(using: appState)
                        self.finishStreaming()
                    }
                }
                if self.isGenerating {
                    // Stream ended cleanly without explicit done (e.g. background drop); reconcile
                    await self.load(using: appState)
                    self.finishStreaming()
                }
            } catch {
                self.flushBufferImmediately()
                if !Task.isCancelled {
                    self.errorMessage = error.localizedDescription
                    Haptics.error()
                }
                await self.load(using: appState)
                self.finishStreaming()
            }
        }
    }

    /// Batch SSE deltas every ~35ms so SwiftUI renders smoothly at 120Hz.
    private func enqueueDelta(_ chunk: String) {
        deltaBuffer += chunk
        if flushTask != nil { return }
        flushTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(35))
            await MainActor.run {
                self?.flushBufferImmediately()
            }
        }
    }

    private func flushBufferImmediately() {
        flushTask?.cancel()
        flushTask = nil
        if !deltaBuffer.isEmpty {
            streamingText += deltaBuffer
            deltaBuffer = ""
        }
    }

    private func finishStreaming() {
        flushTask?.cancel()
        flushTask = nil
        deltaBuffer = ""
        isGenerating = false
        streamingTurnId = nil
        streamingText = ""
        statusPhase = nil
        streamTask = nil
    }
}
