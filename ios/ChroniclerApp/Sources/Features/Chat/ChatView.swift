import PhotosUI
import SwiftUI
import UIKit

struct ChatView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.scenePhase) private var scenePhase

    @State private var vm: ChatViewModel
    @State private var editingTurn: ChatTurn?
    @State private var editDraft: String = ""
    @State private var showSceneSettings: Bool = false
    @State private var pickedPhoto: PhotosPickerItem?
    @State private var isNearBottom: Bool = true
    @FocusState private var composerFocused: Bool

    init(session: SessionMeta) {
        _vm = State(initialValue: ChatViewModel(session: session))
    }

    private var primaryCharacter: Character? {
        guard let firstId = vm.session.characterIds.first else { return nil }
        return appState.character(for: firstId)
    }

    var body: some View {
        VStack(spacing: 0) {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 14) {
                        ForEach(vm.turns) { turn in
                            let isReplacingThisTurn = vm.isGenerating && vm.streamingTurnId == turn.id
                            if isReplacingThisTurn {
                                StreamingBubbleView(
                                    speakerName: primaryCharacter?.name ?? "角色",
                                    avatarUrl: primaryCharacter?.avatarUrl,
                                    client: appState.client,
                                    text: vm.streamingText,
                                    thinking: vm.streamingThinking,
                                    statusLabel: vm.statusLabel,
                                    toolNotes: vm.toolNotes
                                )
                                .id(turn.id)
                            } else {
                                MessageBubbleView(
                                    turn: turn,
                                    character: appState.character(for: turn.speaker) ?? primaryCharacter,
                                    client: appState.client,
                                    isBusy: vm.isGenerating,
                                    onSwipe: { delta in
                                        Task { await vm.switchSwipe(turn: turn, delta: delta, using: appState) }
                                    },
                                    onEdit: {
                                        editingTurn = turn
                                        editDraft = turn.content
                                    },
                                    onRegenerate: {
                                        vm.regenerate(turn: turn, using: appState)
                                    },
                                    onContinue: {
                                        vm.continueTurn(turn, using: appState)
                                    },
                                    onDelete: { truncate in
                                        Task { await vm.deleteTurn(turn, truncateAfter: truncate, using: appState) }
                                    }
                                )
                                .id(turn.id)
                            }
                        }

                        // Brand-new streaming reply (not yet in vm.turns)
                        if vm.isGenerating,
                           (vm.streamingTurnId == nil || !vm.turns.contains(where: { $0.id == vm.streamingTurnId })) {
                            StreamingBubbleView(
                                speakerName: primaryCharacter?.name ?? "角色",
                                avatarUrl: primaryCharacter?.avatarUrl,
                                client: appState.client,
                                text: vm.streamingText,
                                thinking: vm.streamingThinking,
                                statusLabel: vm.statusLabel,
                                toolNotes: vm.toolNotes
                            )
                            .id("streaming-draft")
                        }

                        Color.clear
                            .frame(height: 1)
                            .id("bottom-anchor")
                            .onAppear { isNearBottom = true }
                            .onDisappear { isNearBottom = false }
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 12)
                }
                .scrollDismissesKeyboard(.interactively)
                .onChange(of: vm.turns.count) { _, _ in
                    scrollToBottom(proxy: proxy, animated: true)
                }
                .onChange(of: vm.streamingText) { _, _ in
                    if isNearBottom {
                        scrollToBottom(proxy: proxy, animated: false)
                    }
                }
                .onAppear {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                        scrollToBottom(proxy: proxy, animated: false)
                    }
                }
                .overlay(alignment: .bottomTrailing) {
                    if !isNearBottom {
                        Button {
                            scrollToBottom(proxy: proxy, animated: true)
                        } label: {
                            Image(systemName: "arrow.down")
                                .font(.footnote.bold())
                                .padding(10)
                                .background(.ultraThinMaterial, in: Circle())
                                .shadow(radius: 3)
                        }
                        .padding(12)
                    }
                }
            }

            if let err = vm.errorMessage {
                HStack(spacing: 8) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .foregroundStyle(.orange)
                    Text(err)
                        .font(.caption)
                        .lineLimit(2)
                    Spacer()
                    Button {
                        vm.errorMessage = nil
                    } label: {
                        Image(systemName: "xmark")
                            .font(.caption)
                    }
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 8)
                .background(Color.orange.opacity(0.12))
            }

            Divider()
            composerBar
        }
        .navigationTitle(vm.session.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    showSceneSettings = true
                } label: {
                    Image(systemName: "sparkles.rectangle.stack")
                }
            }
        }
        .task {
            await vm.load(using: appState)
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active {
                Task { await vm.syncAfterForeground(using: appState) }
            }
        }
        .onChange(of: pickedPhoto) { _, item in
            guard let item else { return }
            Task {
                defer { pickedPhoto = nil }
                if let data = try? await item.loadTransferable(type: Data.self),
                   let img = UIImage(data: data) {
                    await vm.uploadImage(img, using: appState)
                }
            }
        }
        .sheet(isPresented: $showSceneSettings) {
            SceneSettingsSheet(session: $vm.session)
        }
        .sheet(item: $editingTurn) { turn in
            NavigationStack {
                TextEditor(text: $editDraft)
                    .padding()
                    .navigationTitle("编辑消息")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("取消") { editingTurn = nil }
                        }
                        ToolbarItem(placement: .confirmationAction) {
                            Button("保存") {
                                let text = editDraft
                                editingTurn = nil
                                Task { await vm.editTurn(turn, newContent: text, using: appState) }
                            }
                            .fontWeight(.semibold)
                        }
                    }
            }
        }
    }

    private var composerBar: some View {
        VStack(spacing: 8) {
            if !vm.pendingAttachments.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(vm.pendingAttachments) { item in
                            ZStack(alignment: .topTrailing) {
                                Image(uiImage: item.thumbnail)
                                    .resizable()
                                    .scaledToFill()
                                    .frame(width: 56, height: 56)
                                    .clipShape(RoundedRectangle(cornerRadius: 8))
                                Button {
                                    vm.removePendingAttachment(id: item.id)
                                } label: {
                                    Image(systemName: "xmark.circle.fill")
                                        .font(.caption)
                                        .foregroundStyle(.white, .black.opacity(0.7))
                                }
                                .offset(x: 4, y: -4)
                            }
                        }
                    }
                    .padding(.horizontal, 14)
                    .padding(.top, 6)
                }
            }

            let uploading = vm.isUploadingImage
            HStack(alignment: .bottom, spacing: 8) {
                PhotosPicker(selection: $pickedPhoto, matching: .images) {
                    if uploading {
                        ProgressView()
                            .frame(width: 30, height: 30)
                    } else {
                        Image(systemName: "photo")
                            .font(.title3)
                            .foregroundStyle(.secondary)
                            .frame(width: 30, height: 30)
                    }
                }
                .disabled(vm.isGenerating || uploading)

                Button {
                    vm.isOocMode.toggle()
                    Haptics.light()
                } label: {
                    Text("OOC")
                        .font(.caption2.bold())
                        .padding(.horizontal, 6)
                        .padding(.vertical, 5)
                        .background(
                            vm.isOocMode ? Color.emeraldAccent.opacity(0.22) : Color.secondary.opacity(0.12),
                            in: Capsule()
                        )
                        .foregroundStyle(vm.isOocMode ? Color.emeraldAccent : .secondary)
                }

                TextField(
                    vm.isOocMode ? "发送场外指令 (OOC)…" : "说点什么，或用 *动作* 描写…",
                    text: $vm.draftText,
                    axis: .vertical
                )
                .lineLimit(1...6)
                .textFieldStyle(.plain)
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 18))
                .focused($composerFocused)

                if vm.isGenerating {
                    Button {
                        vm.stop(using: appState)
                    } label: {
                        Image(systemName: "stop.circle.fill")
                            .font(.title2)
                            .foregroundStyle(.red)
                    }
                } else {
                    Button {
                        vm.send(using: appState)
                    } label: {
                        Image(systemName: "arrow.up.circle.fill")
                            .font(.title2)
                            .foregroundStyle(canSend ? Color.emeraldAccent : Color.secondary.opacity(0.4))
                    }
                    .disabled(!canSend)
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
        }
        .background(.bar)
    }

    private var canSend: Bool {
        !vm.draftText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !vm.pendingAttachments.isEmpty
    }

    private func scrollToBottom(proxy: ScrollViewProxy, animated: Bool) {
        if animated {
            withAnimation(.easeOut(duration: 0.2)) {
                proxy.scrollTo("bottom-anchor", anchor: .bottom)
            }
        } else {
            proxy.scrollTo("bottom-anchor", anchor: .bottom)
        }
    }
}

// MARK: - Message Bubbles

private struct MessageBubbleView: View {
    let turn: ChatTurn
    let character: Character?
    let client: APIClient?
    let isBusy: Bool
    let onSwipe: (Int) -> Void
    let onEdit: () -> Void
    let onRegenerate: () -> Void
    let onContinue: () -> Void
    let onDelete: (Bool) -> Void

    private var isUser: Bool { turn.role == "user" }

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            if isUser {
                Spacer(minLength: 42)
            } else {
                AuthenticatedImage(
                    urlString: character?.avatarUrl,
                    client: client,
                    fallbackLetter: character?.name ?? "AI"
                )
                .frame(width: 32, height: 32)
                .clipShape(Circle())
            }

            VStack(alignment: isUser ? .trailing : .leading, spacing: 6) {
                if !isUser, let name = character?.name {
                    Text(name)
                        .font(.caption.weight(.medium))
                        .foregroundStyle(.secondary)
                }

                if let attachments = turn.attachments, !attachments.isEmpty {
                    HStack(spacing: 6) {
                        ForEach(attachments) { att in
                            AuthenticatedImage(
                                urlString: "/api/attachments/\(att.id)",
                                client: client,
                                fallbackLetter: "图"
                            )
                            .frame(width: 140, height: 140)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                        }
                    }
                }

                MarkdownTextView(text: turn.content)
                    .padding(.horizontal, 13)
                    .padding(.vertical, 10)
                    .background(
                        isUser
                            ? Color.emeraldAccent.opacity(0.22)
                            : Color(uiColor: .secondarySystemBackground),
                        in: RoundedRectangle(cornerRadius: 16)
                    )
                    .contextMenu {
                        Button {
                            UIPasteboard.general.string = turn.content
                        } label: {
                            Label("复制", systemImage: "doc.on.doc")
                        }
                        Button(action: onEdit) {
                            Label("编辑", systemImage: "pencil")
                        }
                        if !isUser {
                            Button(action: onRegenerate) {
                                Label("重新生成 (Swipe)", systemImage: "arrow.clockwise")
                            }
                            .disabled(isBusy)
                            Button(action: onContinue) {
                                Label("继续续写", systemImage: "text.append")
                            }
                            .disabled(isBusy)
                        }
                        Divider()
                        Button(role: .destructive) {
                            onDelete(false)
                        } label: {
                            Label("删除此条", systemImage: "trash")
                        }
                        Button(role: .destructive) {
                            onDelete(true)
                        } label: {
                            Label("回溯至此（删除之后全部）", systemImage: "backward.end.alt")
                        }
                    }

                if !isUser && turn.swipeCount > 1 {
                    HStack(spacing: 8) {
                        Button {
                            onSwipe(-1)
                        } label: {
                            Image(systemName: "chevron.left")
                        }
                        .disabled(turn.effectiveSwipeIndex <= 0 || isBusy)

                        Text("\(turn.effectiveSwipeIndex + 1) / \(turn.swipeCount)")
                            .font(.caption2.monospacedDigit())
                            .foregroundStyle(.secondary)

                        Button {
                            onSwipe(1)
                        } label: {
                            Image(systemName: "chevron.right")
                        }
                        .disabled(turn.effectiveSwipeIndex >= turn.swipeCount - 1 || isBusy)
                    }
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .padding(.horizontal, 4)
                }
            }

            if !isUser {
                Spacer(minLength: 24)
            }
        }
    }
}

private struct StreamingBubbleView: View {
    let speakerName: String
    let avatarUrl: String?
    let client: APIClient?
    let text: String
    let thinking: String
    let statusLabel: String?
    let toolNotes: [String]

    @State private var showThinking: Bool = false

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            AuthenticatedImage(
                urlString: avatarUrl,
                client: client,
                fallbackLetter: speakerName
            )
            .frame(width: 32, height: 32)
            .clipShape(Circle())

            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Text(speakerName)
                        .font(.caption.weight(.medium))
                        .foregroundStyle(.secondary)
                    if let statusLabel {
                        Text(statusLabel)
                            .font(.caption2)
                            .foregroundStyle(Color.emeraldAccent)
                    }
                }

                if !thinking.isEmpty {
                    DisclosureGroup("思考过程", isExpanded: $showThinking) {
                        Text(thinking)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .font(.caption.bold())
                    .padding(10)
                    .background(Color.secondary.opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
                }

                ForEach(toolNotes, id: \.self) { note in
                    Label(note, systemImage: "wrench.and.screwdriver")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }

                Group {
                    if text.isEmpty {
                        HStack(spacing: 6) {
                            ProgressView()
                                .controlSize(.small)
                            Text("正在酝酿回复…")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                    } else {
                        MarkdownTextView(text: text)
                    }
                }
                .padding(.horizontal, 13)
                .padding(.vertical, 10)
                .background(Color(uiColor: .secondarySystemBackground), in: RoundedRectangle(cornerRadius: 16))
            }

            Spacer(minLength: 24)
        }
    }
}

private struct MarkdownTextView: View {
    let text: String

    var body: some View {
        if let attr = try? AttributedString(
            markdown: text,
            options: AttributedString.MarkdownParsingOptions(
                interpretedSyntax: .inlineOnlyPreservingWhitespace
            )
        ) {
            Text(attr)
                .font(.body)
                .textSelection(.enabled)
        } else {
            Text(text)
                .font(.body)
                .textSelection(.enabled)
        }
    }
}

// MARK: - Scene Settings Sheet

private struct SceneSettingsSheet: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    @Binding var session: SessionMeta

    @State private var title: String = ""
    @State private var authorNote: String = ""
    @State private var authorNoteDepth: Int = 0
    @State private var presetId: String = "slow_burn"
    @State private var intensityId: String = "neutral"
    @State private var personaId: String = "default"
    @State private var isSaving: Bool = false

    private let presets: [(String, String)] = [
        ("slow_burn", "Slow Burn（细腻对话）"),
        ("high_heat", "High Heat（高张力）"),
        ("companion", "Companion（温暖陪伴）"),
        ("storyteller", "Storyteller（叙事小说）"),
        ("game_master", "Game Master（跑团主持）"),
        ("canon_keeper", "Canon Keeper（严谨设定）"),
    ]

    private let intensities: [(String, String)] = [
        ("neutral", "Neutral（默认）"),
        ("fade_to_black", "Fade to Black（含蓄留白）"),
        ("tasteful", "Tasteful（氛围感）"),
        ("explicit", "Explicit（直白描写）"),
    ]

    var body: some View {
        NavigationStack {
            Form {
                Section("会话信息") {
                    TextField("会话标题", text: $title)
                }

                Section("人设与风格") {
                    if let personas = appState.config?.userPersonas, !personas.isEmpty {
                        Picker("我的人设 (Persona)", selection: $personaId) {
                            ForEach(personas) { p in
                                Text(p.name).tag(p.id)
                            }
                        }
                    }

                    Picker("采样预设", selection: $presetId) {
                        ForEach(presets, id: \.0) { id, label in
                            Text(label).tag(id)
                        }
                    }

                    Picker("场景张力", selection: $intensityId) {
                        ForEach(intensities, id: \.0) { id, label in
                            Text(label).tag(id)
                        }
                    }
                }

                Section {
                    TextEditor(text: $authorNote)
                        .frame(minHeight: 90)
                    Stepper("注入深度：\(authorNoteDepth == 0 ? "系统提示词" : "倒数第 \(authorNoteDepth) 条")", value: $authorNoteDepth, in: 0...10)
                } header: {
                    Text("作者注 (Author's Note)")
                } footer: {
                    Text("深度 0 放在系统提示词中；深度 > 0 会作为近距离导演指令插入最近几轮对话中。")
                }
            }
            .navigationTitle("场景设置")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") {
                        Task { await save() }
                    }
                    .fontWeight(.semibold)
                    .disabled(isSaving)
                }
            }
            .onAppear {
                title = session.title
                authorNote = session.authorNote ?? ""
                authorNoteDepth = session.authorNoteDepth ?? 0
                presetId = session.presetId ?? "slow_burn"
                intensityId = session.intensityId ?? "neutral"
                personaId = session.personaId ?? appState.config?.activePersonaId ?? "default"
            }
        }
    }

    private func save() async {
        guard let client = appState.client else { return }
        isSaving = true
        defer { isSaving = false }
        if let updated = try? await client.updateSession(
            id: session.id,
            title: title,
            authorNote: authorNote,
            authorNoteDepth: authorNoteDepth,
            personaId: personaId,
            presetId: presetId,
            intensityId: intensityId
        ) {
            session = updated
            appState.upsertSession(updated)
            Haptics.success()
            dismiss()
        }
    }
}
