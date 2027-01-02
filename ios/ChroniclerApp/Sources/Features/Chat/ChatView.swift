import PhotosUI
import SwiftUI
import UIKit

struct ChatView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.dismiss) private var dismiss

    @State private var vm: ChatViewModel
    @State private var editingTurn: ChatTurn?
    @State private var editDraft: String = ""
    @State private var showSceneSettings: Bool = false
    @State private var pickedPhoto: PhotosPickerItem?
    @State private var isNearBottom: Bool = true
    @State private var copiedTurnId: String?
    @State private var expandedTurnId: String?
    @State private var novelComposerOpen: Bool = false
    @FocusState private var composerFocused: Bool

    init(session: SessionMeta) {
        _vm = State(initialValue: ChatViewModel(session: session))
    }

    private var primaryCharacter: Character? {
        guard let firstId = vm.session.characterIds.first else { return nil }
        return appState.character(for: firstId)
    }

    private var stageColor: Color {
        ChroniclerTheme.color(for: primaryCharacter)
    }

    private var lastAssistantTurn: ChatTurn? {
        vm.turns.last(where: { $0.role == "assistant" })
    }

    private var activeModelLabel: String? {
        appState.health?.activeProvider?.model
    }

    private var isNovelMode: Bool {
        appState.chatViewMode == "novel"
    }

    var body: some View {
        Group {
            if isNovelMode {
                novelStageView
            } else {
                scrollStageView
            }
        }
        .toolbar(.hidden, for: .tabBar)
        .toolbar(.hidden, for: .navigationBar)
        .navigationBarBackButtonHidden(true)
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
                    .font(.body)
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

    // MARK: - HUD (Shared between Scroll & Novel modes)

    private var floatingHud: some View {
        HStack(spacing: 8) {
            StageHudButton(icon: "chevron.left") {
                dismiss()
            }

            StageHudButton(
                icon: isNovelMode ? "list.bullet.rectangle" : "theatermasks.fill",
                label: isNovelMode ? "对话流" : "剧场"
            ) {
                withAnimation(.easeInOut(duration: 0.22)) {
                    appState.chatViewMode = isNovelMode ? "scroll" : "novel"
                    novelComposerOpen = false
                }
                Haptics.light()
            }

            Spacer()

            StageHudButton(icon: "sparkles.rectangle.stack") {
                showSceneSettings = true
            }
        }
        .padding(.horizontal, 14)
        .padding(.top, 6)
    }

    // MARK: - Mode 1: Scroll Mode (Web Mobile `.v-scroll`)

    private var scrollStageView: some View {
        VStack(spacing: 0) {
            // Signature slanted coloured character stage header (`.v-side` on mobile)
            scrollStageHeader

            // Dialogue flow on Chronicler page background (#F2F4FB / #14121F)
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 18) {
                        ForEach(vm.turns) { turn in
                            let isReplacingThisTurn = vm.isGenerating && vm.streamingTurnId == turn.id
                            if isReplacingThisTurn {
                                StreamingTurnCard(
                                    speakerName: primaryCharacter?.name ?? "角色",
                                    tagColor: stageColor,
                                    text: vm.streamingText,
                                    thinking: vm.streamingThinking,
                                    statusLabel: vm.statusLabel,
                                    toolNotes: vm.toolNotes
                                )
                                .id(turn.id)
                            } else {
                                ChroniclerTurnCard(
                                    turn: turn,
                                    character: appState.character(for: turn.speaker) ?? primaryCharacter,
                                    client: appState.client,
                                    isLatestAssistant: turn.id == lastAssistantTurn?.id,
                                    isExpanded: expandedTurnId == turn.id,
                                    isBusy: vm.isGenerating,
                                    wasCopied: copiedTurnId == turn.id,
                                    onToggleExpand: {
                                        withAnimation(.easeOut(duration: 0.16)) {
                                            expandedTurnId = (expandedTurnId == turn.id) ? nil : turn.id
                                        }
                                    },
                                    onCopy: { copyTurn(turn) },
                                    onSwipe: { delta in
                                        Task { await vm.switchSwipe(turn: turn, delta: delta, using: appState) }
                                    },
                                    onEdit: {
                                        editingTurn = turn
                                        editDraft = turn.content
                                    },
                                    onRegenerate: { vm.regenerate(turn: turn, using: appState) },
                                    onContinue: { vm.continueTurn(turn, using: appState) },
                                    onDelete: { truncate in
                                        Task { await vm.deleteTurn(turn, truncateAfter: truncate, using: appState) }
                                    }
                                )
                                .id(turn.id)
                            }
                        }

                        if vm.isGenerating,
                           (vm.streamingTurnId == nil || !vm.turns.contains(where: { $0.id == vm.streamingTurnId })) {
                            StreamingTurnCard(
                                speakerName: primaryCharacter?.name ?? "角色",
                                tagColor: stageColor,
                                text: vm.streamingText,
                                thinking: vm.streamingThinking,
                                statusLabel: vm.statusLabel,
                                toolNotes: vm.toolNotes
                            )
                            .id("streaming-draft")
                        }

                        Color.clear
                            .frame(height: 8)
                            .id("bottom-anchor")
                            .onAppear { isNearBottom = true }
                            .onDisappear { isNearBottom = false }
                    }
                    .padding(.horizontal, 14)
                    .padding(.top, 12)
                    .padding(.bottom, 10)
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
                                .foregroundStyle(.white)
                                .padding(11)
                                .background(ChroniclerTheme.boxDark, in: Circle())
                                .shadow(color: .black.opacity(0.22), radius: 6, y: 2)
                        }
                        .padding(.trailing, 14)
                        .padding(.bottom, 10)
                    }
                }
            }

            errorBanner

            // Signature Dark-Ink Composer Card (`.c-box`)
            darkComposerCard(compact: false)
                .padding(.horizontal, 12)
                .padding(.bottom, 8)
                .padding(.top, 4)
        }
        .background(ChroniclerTheme.pageBackground(for: colorScheme).ignoresSafeArea())
    }

    private var scrollStageHeader: some View {
        let collapsed = composerFocused
        return ZStack(alignment: .top) {
            // Slanted colour + halftone dot backdrop
            stageColor
                .overlay(HalftoneDotOverlay())
                .clipShape(SlantedBottomShape(drop: collapsed ? 0 : 18))
                .ignoresSafeArea(edges: .top)

            VStack(spacing: 0) {
                floatingHud

                if !collapsed {
                    HStack(alignment: .bottom, spacing: 12) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(vm.session.title)
                                .font(.title3.weight(.black))
                                .foregroundStyle(ChroniclerTheme.cardInk)
                                .lineLimit(1)
                            if let model = activeModelLabel, !model.isEmpty {
                                HStack(spacing: 5) {
                                    Circle()
                                        .fill(ChroniclerTheme.boxDark)
                                        .frame(width: 6, height: 6)
                                    Text(model)
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(ChroniclerTheme.cardInk.opacity(0.8))
                                }
                                .padding(.horizontal, 9)
                                .padding(.vertical, 3)
                                .background(Color.white.opacity(0.75), in: Capsule())
                            }
                        }
                        .padding(.bottom, 18)

                        Spacer()

                        // Tilted white-bordered portrait card (`.v-stand > img.cover`)
                        AuthenticatedImage(
                            urlString: primaryCharacter?.avatarUrl,
                            client: appState.client,
                            fallbackLetter: primaryCharacter?.name ?? vm.session.title
                        )
                        .frame(width: 72, height: 96)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                        .overlay(
                            RoundedRectangle(cornerRadius: 10)
                                .stroke(Color.white, lineWidth: 3.5)
                        )
                        .rotationEffect(.degrees(-2.5))
                        .shadow(color: .black.opacity(0.22), radius: 10, y: 4)
                        .padding(.bottom, 4)
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 4)
                }
            }
        }
        .frame(height: collapsed ? 54 : 156)
        .animation(.easeOut(duration: 0.2), value: collapsed)
    }

    // MARK: - Mode 2: Visual Novel Mode (Web Mobile `.v-novel`)

    private var novelStageView: some View {
        ZStack {
            // Full-screen character colour + halftone stage
            stageColor
                .overlay(HalftoneDotOverlay(dotColor: .black.opacity(0.09), spacing: 18, dotRadius: 1.8))
                .ignoresSafeArea()

            VStack(spacing: 0) {
                floatingHud

                // Centered big tilted white-framed portrait card (`.v-stand > img.cover`)
                Spacer(minLength: 8)
                if !composerFocused {
                    AuthenticatedImage(
                        urlString: primaryCharacter?.avatarUrl,
                        client: appState.client,
                        fallbackLetter: primaryCharacter?.name ?? vm.session.title
                    )
                    .frame(width: 196, height: 268)
                    .clipShape(RoundedRectangle(cornerRadius: 16))
                    .overlay(
                        RoundedRectangle(cornerRadius: 16)
                            .stroke(Color.white, lineWidth: 6)
                    )
                    .rotationEffect(.degrees(-2))
                    .shadow(color: Color(hex: "#14121F").opacity(0.42), radius: 22, y: 12)
                    .transition(.opacity.combined(with: .scale(scale: 0.96)))
                }
                Spacer(minLength: 10)

                errorBanner

                // Bottom Galgame Dialogue / Reply Box
                VStack(alignment: .leading, spacing: 0) {
                    if novelComposerOpen && !vm.isGenerating {
                        HStack {
                            SlantedNameTag(name: "你的回复", color: ChroniclerTheme.mustardHot, fontSize: 16)
                                .padding(.leading, 14)
                                .offset(y: 8)
                                .zIndex(1)
                            Spacer()
                            Button {
                                novelComposerOpen = false
                                composerFocused = false
                            } label: {
                                Text("看对话")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(ChroniclerTheme.cardInk)
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 6)
                                    .background(Color.white, in: RoundedRectangle(cornerRadius: 9))
                            }
                            .padding(.trailing, 8)
                            .padding(.bottom, 4)
                        }
                        darkComposerCard(compact: true)
                    } else {
                        novelDialogueBox
                    }
                }
                .padding(.horizontal, 12)
                .padding(.bottom, 10)
            }
        }
    }

    private var novelDialogueBox: some View {
        let displayTurn = lastAssistantTurn
        let isStreamingNow = vm.isGenerating
        let displayText = isStreamingNow ? vm.streamingText : (displayTurn?.content ?? "点击下方「回复」开始这段故事。")

        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .bottom) {
                SlantedNameTag(
                    name: primaryCharacter?.name ?? vm.session.title,
                    color: stageColor,
                    fontSize: 18
                )
                .padding(.leading, 14)
                .offset(y: 10)
                .zIndex(1)

                Spacer()

                if isStreamingNow, let status = vm.statusLabel {
                    Text(status)
                        .font(.caption.weight(.bold))
                        .foregroundStyle(ChroniclerTheme.cardInk)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 5)
                        .background(ChroniclerTheme.mustardHot, in: Capsule())
                        .padding(.trailing, 6)
                        .padding(.bottom, 6)
                }
            }

            VStack(alignment: .leading, spacing: 12) {
                ScrollView {
                    if isStreamingNow && displayText.isEmpty {
                        HStack(spacing: 8) {
                            ProgressView().tint(ChroniclerTheme.mustardHot)
                            Text("正在酝酿回复…")
                                .font(.body)
                                .foregroundStyle(ChroniclerTheme.boxMuted)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.vertical, 8)
                    } else {
                        RoleplayTextView(
                            text: displayText,
                            primaryColor: .white,
                            mutedColor: ChroniclerTheme.boxMuted
                        )
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                .frame(minHeight: 104, maxHeight: 230)

                // Galgame bottom tool bar (`.v-tools`)
                HStack(spacing: 10) {
                    if let turn = displayTurn, !isStreamingNow {
                        Button { vm.regenerate(turn: turn, using: appState) } label: {
                            Image(systemName: "arrow.clockwise")
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(ChroniclerTheme.boxMuted)
                                .frame(width: 36, height: 36)
                                .background(ChroniclerTheme.boxRaise.opacity(0.6), in: RoundedRectangle(cornerRadius: 9))
                        }

                        Button { vm.continueTurn(turn, using: appState) } label: {
                            Image(systemName: "text.append")
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(ChroniclerTheme.boxMuted)
                                .frame(width: 36, height: 36)
                                .background(ChroniclerTheme.boxRaise.opacity(0.6), in: RoundedRectangle(cornerRadius: 9))
                        }

                        if turn.swipeCount > 1 {
                            HStack(spacing: 4) {
                                Button {
                                    Task { await vm.switchSwipe(turn: turn, delta: -1, using: appState) }
                                } label: {
                                    Image(systemName: "chevron.left")
                                }
                                .disabled(turn.effectiveSwipeIndex <= 0)

                                Text("\(turn.effectiveSwipeIndex + 1)/\(turn.swipeCount)")
                                    .font(.caption.monospacedDigit().weight(.bold))

                                Button {
                                    Task { await vm.switchSwipe(turn: turn, delta: 1, using: appState) }
                                } label: {
                                    Image(systemName: "chevron.right")
                                }
                                .disabled(turn.effectiveSwipeIndex >= turn.swipeCount - 1)
                            }
                            .foregroundStyle(ChroniclerTheme.boxMuted)
                            .padding(.horizontal, 8)
                            .frame(height: 36)
                            .background(ChroniclerTheme.boxRaise.opacity(0.6), in: RoundedRectangle(cornerRadius: 9))
                        }
                    }

                    Spacer()

                    if isStreamingNow {
                        Button {
                            vm.stop(using: appState)
                        } label: {
                            Text("停止")
                                .font(.subheadline.weight(.black))
                                .foregroundStyle(ChroniclerTheme.cardInk)
                                .padding(.horizontal, 20)
                                .frame(height: 40)
                                .background(Color.white, in: RoundedRectangle(cornerRadius: 10))
                        }
                    } else {
                        Button {
                            novelComposerOpen = true
                            composerFocused = true
                            Haptics.light()
                        } label: {
                            Label("回复", systemImage: "pencil.line")
                                .font(.subheadline.weight(.black))
                                .foregroundStyle(ChroniclerTheme.cardInk)
                                .padding(.horizontal, 20)
                                .frame(height: 40)
                                .background(ChroniclerTheme.mustardHot, in: RoundedRectangle(cornerRadius: 10))
                        }
                    }
                }
            }
            .padding(.horizontal, 18)
            .padding(.top, 20)
            .padding(.bottom, 14)
            .background(ChroniclerTheme.boxDark, in: RoundedRectangle(cornerRadius: 18))
            .shadow(color: .black.opacity(0.35), radius: 18, y: 8)
        }
    }

    // MARK: - Signature Dark-Ink Composer Card (`.c-box`)

    private func darkComposerCard(compact: Bool) -> some View {
        let uploading = vm.isUploadingImage
        return VStack(spacing: 8) {
            if !vm.pendingAttachments.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(vm.pendingAttachments) { item in
                            ZStack(alignment: .topTrailing) {
                                Image(uiImage: item.thumbnail)
                                    .resizable()
                                    .scaledToFill()
                                    .frame(width: 56, height: 56)
                                    .clipShape(RoundedRectangle(cornerRadius: 10))
                                Button {
                                    vm.removePendingAttachment(id: item.id)
                                } label: {
                                    Image(systemName: "xmark.circle.fill")
                                        .font(.caption)
                                        .foregroundStyle(.white, .black.opacity(0.75))
                                }
                                .offset(x: 4, y: -4)
                            }
                        }
                    }
                }
            }

            TextField(
                "",
                text: $vm.draftText,
                prompt: Text(verbatim: vm.isOocMode ? "写给导演的场外指令 (OOC)…" : "说点什么，或用 *星号* 描写动作…")
                    .foregroundStyle(Color(hex: "#B9B5D0")),
                axis: .vertical
            )
            .lineLimit(compact ? 2...5 : 1...5)
            .font(.system(size: 16, weight: .medium))
            .foregroundStyle(.white)
            .tint(ChroniclerTheme.mustardHot)
            .textFieldStyle(.plain)
            .focused($composerFocused)

            HStack(spacing: 8) {
                PhotosPicker(selection: $pickedPhoto, matching: .images) {
                    if uploading {
                        ProgressView()
                            .tint(ChroniclerTheme.mustardHot)
                            .frame(width: 34, height: 34)
                    } else {
                        Image(systemName: "photo")
                            .font(.system(size: 16, weight: .semibold))
                            .foregroundStyle(ChroniclerTheme.boxMuted)
                            .frame(width: 34, height: 34)
                            .background(ChroniclerTheme.boxRaise.opacity(0.65), in: RoundedRectangle(cornerRadius: 9))
                    }
                }
                .disabled(vm.isGenerating || uploading)

                Button {
                    vm.isOocMode.toggle()
                    Haptics.light()
                } label: {
                    Text("OOC")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(vm.isOocMode ? ChroniclerTheme.cardInk : ChroniclerTheme.boxMuted)
                        .padding(.horizontal, 10)
                        .frame(height: 34)
                        .background(
                            vm.isOocMode ? ChroniclerTheme.mustardHot : ChroniclerTheme.boxRaise.opacity(0.65),
                            in: RoundedRectangle(cornerRadius: 9)
                        )
                }

                Spacer()

                if vm.isGenerating {
                    Button {
                        vm.stop(using: appState)
                    } label: {
                        Text("停止")
                            .font(.subheadline.weight(.black))
                            .foregroundStyle(ChroniclerTheme.cardInk)
                            .padding(.horizontal, 20)
                            .frame(height: 36)
                            .background(Color.white, in: RoundedRectangle(cornerRadius: 10))
                    }
                } else {
                    Button {
                        if isNovelMode { novelComposerOpen = false }
                        composerFocused = false
                        vm.send(using: appState)
                    } label: {
                        Text("发送")
                            .font(.subheadline.weight(.black))
                            .foregroundStyle(ChroniclerTheme.cardInk)
                            .padding(.horizontal, 22)
                            .frame(height: 36)
                            .background(
                                canSend ? ChroniclerTheme.mustardHot : ChroniclerTheme.mustardHot.opacity(0.35),
                                in: RoundedRectangle(cornerRadius: 10)
                            )
                    }
                    .disabled(!canSend)
                }
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .background(ChroniclerTheme.boxDark, in: RoundedRectangle(cornerRadius: 18))
        .shadow(color: .black.opacity(0.22), radius: 12, y: 4)
    }

    @ViewBuilder
    private var errorBanner: some View {
        if let err = vm.errorMessage {
            HStack(spacing: 8) {
                Image(systemName: "exclamationmark.triangle.fill")
                    .foregroundStyle(ChroniclerTheme.mustardHot)
                Text(err)
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.white)
                    .lineLimit(2)
                Spacer()
                Button {
                    vm.errorMessage = nil
                } label: {
                    Image(systemName: "xmark")
                        .font(.caption.bold())
                        .foregroundStyle(.white.opacity(0.8))
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .background(Color(hex: "#7A1C32"), in: RoundedRectangle(cornerRadius: 12))
            .padding(.horizontal, 12)
            .padding(.bottom, 4)
        }
    }

    private var canSend: Bool {
        !vm.draftText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !vm.pendingAttachments.isEmpty
    }

    private func copyTurn(_ turn: ChatTurn) {
        UIPasteboard.general.string = turn.content
        copiedTurnId = turn.id
        Haptics.light()
        Task {
            try? await Task.sleep(for: .seconds(1.5))
            if copiedTurnId == turn.id { copiedTurnId = nil }
        }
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

// MARK: - Chronicler Web-Style Turn Card (`.t-turn`)

private struct ChroniclerTurnCard: View {
    @Environment(\.colorScheme) private var colorScheme

    let turn: ChatTurn
    let character: Character?
    let client: APIClient?
    let isLatestAssistant: Bool
    let isExpanded: Bool
    let isBusy: Bool
    let wasCopied: Bool
    let onToggleExpand: () -> Void
    let onCopy: () -> Void
    let onSwipe: (Int) -> Void
    let onEdit: () -> Void
    let onRegenerate: () -> Void
    let onContinue: () -> Void
    let onDelete: (Bool) -> Void

    private var isUser: Bool { turn.role == "user" }
    private var tagColor: Color { ChroniclerTheme.color(for: character) }

    var body: some View {
        if isUser {
            userTurnCard
        } else {
            assistantTurnCard
        }
    }

    /// `.t-turn.mine`: right-aligned dark ink bubble (#1D1A33) with white text
    private var userTurnCard: some View {
        HStack {
            Spacer(minLength: 44)
            VStack(alignment: .trailing, spacing: 6) {
                if let attachments = turn.attachments, !attachments.isEmpty {
                    HStack(spacing: 6) {
                        ForEach(attachments) { att in
                            AuthenticatedImage(
                                urlString: "/api/attachments/\(att.id)",
                                client: client,
                                fallbackLetter: "图"
                            )
                            .frame(width: 150, height: 150)
                            .clipShape(RoundedRectangle(cornerRadius: 14))
                        }
                    }
                }

                if !turn.content.isEmpty {
                    RoleplayTextView(
                        text: turn.content,
                        primaryColor: .white,
                        mutedColor: ChroniclerTheme.boxMuted
                    )
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                    .background(
                        ChroniclerTheme.boxDark,
                        in: UnevenRoundedRectangle(
                            topLeadingRadius: 18,
                            bottomLeadingRadius: 18,
                            bottomTrailingRadius: 4,
                            topTrailingRadius: 18
                        )
                    )
                    .contextMenu { bubbleContextMenu }
                }
            }
        }
    }

    /// `.t-turn.theirs`: slanted coloured NameTag perched atop crisp white/panel card
    private var assistantTurnCard: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .bottom) {
                SlantedNameTag(
                    name: character?.name ?? "角色",
                    color: tagColor,
                    fontSize: 15
                )
                .padding(.leading, 12)
                .offset(y: 9)
                .zIndex(1)

                Spacer()

                if turn.swipeCount > 1 {
                    swipeControl
                        .padding(.trailing, 4)
                        .padding(.bottom, 4)
                }
            }

            VStack(alignment: .leading, spacing: 10) {
                RoleplayTextView(
                    text: turn.content,
                    primaryColor: ChroniclerTheme.primaryInk(for: colorScheme),
                    mutedColor: ChroniclerTheme.mutedInk(for: colorScheme)
                )
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
                .onTapGesture(perform: onToggleExpand)

                if (isLatestAssistant || isExpanded) && !isBusy {
                    Divider()
                        .overlay(ChroniclerTheme.lineColor(for: colorScheme))

                    HStack(spacing: 14) {
                        actionPill(icon: "arrow.clockwise", label: "重说", action: onRegenerate)
                        if isLatestAssistant {
                            actionPill(icon: "text.append", label: "续写", action: onContinue)
                        }
                        actionPill(icon: "pencil", label: "编辑", action: onEdit)
                        actionPill(
                            icon: wasCopied ? "checkmark" : "doc.on.doc",
                            label: wasCopied ? "已复制" : "复制",
                            action: onCopy
                        )
                        Spacer()
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 18)
            .padding(.bottom, 12)
            .background(
                ChroniclerTheme.panelBackground(for: colorScheme),
                in: RoundedRectangle(cornerRadius: 18)
            )
            .shadow(color: .black.opacity(colorScheme == .dark ? 0.25 : 0.05), radius: 8, y: 2)
            .contextMenu { bubbleContextMenu }
        }
    }

    private var swipeControl: some View {
        HStack(spacing: 6) {
            Button { onSwipe(-1) } label: {
                Image(systemName: "chevron.left")
                    .frame(width: 22, height: 22)
            }
            .disabled(turn.effectiveSwipeIndex <= 0 || isBusy)

            Text("\(turn.effectiveSwipeIndex + 1)/\(turn.swipeCount)")
                .font(.caption2.monospacedDigit().weight(.bold))

            Button { onSwipe(1) } label: {
                Image(systemName: "chevron.right")
                    .frame(width: 22, height: 22)
            }
            .disabled(turn.effectiveSwipeIndex >= turn.swipeCount - 1 || isBusy)
        }
        .font(.caption)
        .foregroundStyle(ChroniclerTheme.primaryInk(for: colorScheme))
        .padding(.horizontal, 8)
        .padding(.vertical, 3)
        .background(ChroniclerTheme.panelBackground(for: colorScheme), in: Capsule())
        .shadow(color: .black.opacity(0.06), radius: 3, y: 1)
    }

    private func actionPill(icon: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 4) {
                Image(systemName: icon)
                Text(label)
            }
            .font(.caption.weight(.bold))
            .foregroundStyle(ChroniclerTheme.mutedInk(for: colorScheme))
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private var bubbleContextMenu: some View {
        Button(action: onCopy) {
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
}

private struct StreamingTurnCard: View {
    @Environment(\.colorScheme) private var colorScheme

    let speakerName: String
    let tagColor: Color
    let text: String
    let thinking: String
    let statusLabel: String?
    let toolNotes: [String]

    @State private var showThinking: Bool = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .bottom) {
                SlantedNameTag(name: speakerName, color: tagColor, fontSize: 15)
                    .padding(.leading, 12)
                    .offset(y: 9)
                    .zIndex(1)

                Spacer()

                if let statusLabel {
                    Text(statusLabel)
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(ChroniclerTheme.cardInk)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 3)
                        .background(ChroniclerTheme.mustardHot, in: Capsule())
                        .padding(.bottom, 4)
                }
            }

            VStack(alignment: .leading, spacing: 10) {
                if !thinking.isEmpty {
                    DisclosureGroup("思考过程", isExpanded: $showThinking) {
                        Text(thinking)
                            .font(.caption)
                            .foregroundStyle(ChroniclerTheme.mutedInk(for: colorScheme))
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .font(.caption.bold())
                }

                ForEach(toolNotes, id: \.self) { note in
                    Label(note, systemImage: "wrench.and.screwdriver")
                        .font(.caption2)
                        .foregroundStyle(ChroniclerTheme.mutedInk(for: colorScheme))
                }

                if text.isEmpty {
                    HStack(spacing: 8) {
                        ProgressView().tint(ChroniclerTheme.mustardHot)
                        Text("正在酝酿回复…")
                            .font(.subheadline)
                            .foregroundStyle(ChroniclerTheme.mutedInk(for: colorScheme))
                    }
                } else {
                    RoleplayTextView(
                        text: text,
                        primaryColor: ChroniclerTheme.primaryInk(for: colorScheme),
                        mutedColor: ChroniclerTheme.mutedInk(for: colorScheme)
                    )
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.top, 18)
            .padding(.bottom, 14)
            .background(
                ChroniclerTheme.panelBackground(for: colorScheme),
                in: RoundedRectangle(cornerRadius: 18)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 18)
                    .stroke(tagColor.opacity(0.65), lineWidth: 1.2)
            )
        }
    }
}

/// Renders roleplay prose matching Web `.t-text`: crisp primary ink for dialogue
/// and soft muted colour for `*action / narration*` spans.
private struct RoleplayTextView: View {
    let text: String
    let primaryColor: Color
    let mutedColor: Color

    var body: some View {
        let paragraphs = text.components(separatedBy: "\n\n")
        VStack(alignment: .leading, spacing: 10) {
            ForEach(Array(paragraphs.enumerated()), id: \.offset) { _, para in
                styledParagraph(para)
                    .font(.system(size: 16.5))
                    .foregroundStyle(primaryColor)
                    .lineSpacing(6)
                    .textSelection(.enabled)
            }
        }
    }

    private func styledParagraph(_ raw: String) -> Text {
        guard var attr = try? AttributedString(
            markdown: raw,
            options: AttributedString.MarkdownParsingOptions(
                interpretedSyntax: .inlineOnlyPreservingWhitespace
            )
        ) else {
            return Text(verbatim: raw)
        }
        for run in attr.runs {
            if let intent = run.inlinePresentationIntent, intent.contains(.emphasized) {
                attr[run.range].foregroundColor = mutedColor
            }
        }
        return Text(attr)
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
