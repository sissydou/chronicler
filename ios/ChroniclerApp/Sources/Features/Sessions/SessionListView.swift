import SwiftUI

struct SessionListView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.colorScheme) private var colorScheme

    @State private var navigationPath: [SessionMeta] = []
    @State private var showNewChatPicker: Bool = false
    @State private var startingCharId: String?

    var body: some View {
        NavigationStack(path: $navigationPath) {
            Group {
                if appState.sessions.isEmpty && !appState.isRefreshing {
                    emptyStateView
                } else {
                    List {
                        ForEach(appState.sessions) { session in
                            NavigationLink(value: session) {
                                SessionRowCard(session: session)
                            }
                            .listRowBackground(Color.clear)
                            .listRowSeparator(.hidden)
                            .listRowInsets(EdgeInsets(top: 6, leading: 14, bottom: 6, trailing: 14))
                            .swipeActions(edge: .trailing) {
                                Button(role: .destructive) {
                                    Task { await deleteSession(session) }
                                } label: {
                                    Label("删除", systemImage: "trash")
                                }
                            }
                        }
                    }
                    .listStyle(.plain)
                    .scrollContentBackground(.hidden)
                    .background(ChroniclerTheme.pageBackground(for: colorScheme))
                    .refreshable {
                        await appState.refreshAll()
                    }
                }
            }
            .navigationTitle("对话")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        if appState.characters.isEmpty {
                            appState.selectedTab = 1
                        } else {
                            showNewChatPicker = true
                        }
                    } label: {
                        Image(systemName: "square.and.pencil")
                            .fontWeight(.bold)
                    }
                }
            }
            .navigationDestination(for: SessionMeta.self) { session in
                ChatView(session: session)
            }
            .sheet(isPresented: $showNewChatPicker) {
                NewSessionSheet { created in
                    navigationPath = [created]
                }
            }
            .onChange(of: appState.activeSessionToOpen) { _, newSession in
                guard let newSession else { return }
                navigationPath = [newSession]
                appState.activeSessionToOpen = nil
            }
        }
    }

    private var emptyStateView: some View {
        ScrollView {
            VStack(spacing: 24) {
                // Signature slanted yellow/mint hero card inspired by Web HomePage `.e-hero`
                ZStack(alignment: .leading) {
                    ChroniclerTheme.mustardHot
                        .overlay(HalftoneDotOverlay())
                        .clipShape(SlantedBottomShape(drop: 20))

                    VStack(alignment: .leading, spacing: 8) {
                        Text("开启一段新故事")
                            .font(.title2.weight(.black))
                            .foregroundStyle(ChroniclerTheme.cardInk)
                        Text("选择一位角色立刻进入剧场或对话流，所有记忆都会持久保存在你的酒馆。")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(ChroniclerTheme.cardInk.opacity(0.82))
                            .lineSpacing(3)
                    }
                    .padding(.horizontal, 20)
                    .padding(.top, 22)
                    .padding(.bottom, 34)
                }
                .clipShape(RoundedRectangle(cornerRadius: 20))
                .padding(.horizontal, 14)
                .padding(.top, 8)

                if !appState.characters.isEmpty {
                    VStack(alignment: .leading, spacing: 12) {
                        HStack {
                            Text("点角色直接开聊")
                                .font(.subheadline.weight(.heavy))
                                .foregroundStyle(ChroniclerTheme.primaryInk(for: colorScheme))
                            Spacer()
                            Button("全部角色") {
                                appState.selectedTab = 1
                            }
                            .font(.caption.weight(.bold))
                        }
                        .padding(.horizontal, 16)

                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 12) {
                                ForEach(appState.characters.prefix(8)) { char in
                                    let cardColor = ChroniclerTheme.color(for: char)
                                    Button {
                                        Task { await quickStart(char) }
                                    } label: {
                                        VStack(spacing: 0) {
                                            ZStack {
                                                cardColor
                                                HalftoneDotOverlay(dotColor: .black.opacity(0.08), spacing: 12, dotRadius: 1.4)
                                                AuthenticatedImage(
                                                    urlString: char.avatarUrl,
                                                    client: appState.client,
                                                    fallbackLetter: char.name
                                                )
                                                .frame(width: 68, height: 88)
                                                .clipShape(RoundedRectangle(cornerRadius: 10))
                                                .overlay(
                                                    RoundedRectangle(cornerRadius: 10)
                                                        .stroke(Color.white, lineWidth: 3)
                                                )
                                                .rotationEffect(.degrees(-2))
                                                .shadow(color: .black.opacity(0.18), radius: 6, y: 3)

                                                if startingCharId == char.id {
                                                    Color.black.opacity(0.35)
                                                    ProgressView().tint(.white)
                                                }
                                            }
                                            .frame(width: 112, height: 116)
                                            .clipped()

                                            Text(char.name)
                                                .font(.caption.weight(.black))
                                                .foregroundStyle(ChroniclerTheme.primaryInk(for: colorScheme))
                                                .lineLimit(1)
                                                .padding(.horizontal, 8)
                                                .padding(.vertical, 9)
                                                .frame(width: 112, alignment: .leading)
                                                .background(ChroniclerTheme.panelBackground(for: colorScheme))
                                        }
                                        .clipShape(RoundedRectangle(cornerRadius: 16))
                                        .shadow(color: .black.opacity(colorScheme == .dark ? 0.25 : 0.08), radius: 8, y: 3)
                                    }
                                    .buttonStyle(.plain)
                                    .disabled(startingCharId != nil)
                                }
                            }
                            .padding(.horizontal, 16)
                            .padding(.bottom, 6)
                        }
                    }
                } else {
                    Button {
                        appState.selectedTab = 1
                    } label: {
                        Label("前往角色库导入角色", systemImage: "person.2.fill")
                            .font(.headline.weight(.black))
                            .foregroundStyle(ChroniclerTheme.cardInk)
                            .padding(.horizontal, 24)
                            .frame(height: 48)
                            .background(ChroniclerTheme.mustardHot, in: RoundedRectangle(cornerRadius: 14))
                    }
                }
            }
            .padding(.bottom, 24)
        }
        .background(ChroniclerTheme.pageBackground(for: colorScheme))
        .refreshable {
            await appState.refreshAll()
        }
    }

    private func quickStart(_ char: Character) async {
        startingCharId = char.id
        defer { startingCharId = nil }
        do {
            let created = try await appState.startNewSession(character: char)
            Haptics.success()
            navigationPath = [created]
        } catch {
            Haptics.error()
        }
    }

    private func deleteSession(_ session: SessionMeta) async {
        guard let client = appState.client else { return }
        do {
            try await client.deleteSession(id: session.id)
            appState.removeSession(id: session.id)
        } catch {
            Haptics.error()
        }
    }
}

private struct SessionRowCard: View {
    @Environment(AppState.self) private var appState
    @Environment(\.colorScheme) private var colorScheme
    let session: SessionMeta

    private var primaryCharacter: Character? {
        guard let firstId = session.characterIds.first else { return nil }
        return appState.character(for: firstId)
    }

    private var accentColor: Color {
        ChroniclerTheme.color(for: primaryCharacter)
    }

    private var timeLabel: String {
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let date = iso.date(from: session.lastAt) ?? ISO8601DateFormatter().date(from: session.lastAt)
        guard let date else { return "\(session.turnCount) 条" }
        let rel = RelativeDateTimeFormatter()
        rel.unitsStyle = .short
        return rel.localizedString(for: date, relativeTo: Date())
    }

    var body: some View {
        HStack(spacing: 12) {
            ZStack {
                accentColor
                AuthenticatedImage(
                    urlString: primaryCharacter?.avatarUrl,
                    client: appState.client,
                    fallbackLetter: primaryCharacter?.name ?? session.title
                )
                .frame(width: 48, height: 48)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .padding(3)
            }
            .frame(width: 54, height: 54)
            .clipShape(RoundedRectangle(cornerRadius: 14))

            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline) {
                    Text(session.title)
                        .font(.system(size: 16, weight: .heavy))
                        .foregroundStyle(ChroniclerTheme.primaryInk(for: colorScheme))
                        .lineLimit(1)
                    Spacer()
                    Text(timeLabel)
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(ChroniclerTheme.mutedInk(for: colorScheme))
                }
                Text(session.preview.isEmpty ? "新对话" : session.preview)
                    .font(.subheadline)
                    .foregroundStyle(ChroniclerTheme.mutedInk(for: colorScheme))
                    .lineLimit(2)
            }
        }
        .padding(12)
        .background(
            ChroniclerTheme.panelBackground(for: colorScheme),
            in: RoundedRectangle(cornerRadius: 16)
        )
        .shadow(color: .black.opacity(colorScheme == .dark ? 0.22 : 0.05), radius: 6, y: 2)
    }
}

private struct NewSessionSheet: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    let onCreated: (SessionMeta) -> Void
    @State private var isCreating: Bool = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            List {
                if let errorMessage {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                        .font(.footnote)
                }
                ForEach(appState.characters) { char in
                    Button {
                        Task {
                            isCreating = true
                            defer { isCreating = false }
                            do {
                                let created = try await appState.startNewSession(character: char)
                                dismiss()
                                onCreated(created)
                            } catch {
                                errorMessage = error.localizedDescription
                            }
                        }
                    } label: {
                        HStack(spacing: 12) {
                            ZStack {
                                ChroniclerTheme.color(for: char)
                                AuthenticatedImage(
                                    urlString: char.avatarUrl,
                                    client: appState.client,
                                    fallbackLetter: char.name
                                )
                                .frame(width: 40, height: 40)
                                .clipShape(RoundedRectangle(cornerRadius: 10))
                                .padding(2)
                            }
                            .frame(width: 44, height: 44)
                            .clipShape(RoundedRectangle(cornerRadius: 12))

                            VStack(alignment: .leading, spacing: 2) {
                                Text(char.name)
                                    .font(.headline)
                                    .foregroundStyle(.primary)
                                if let desc = char.description, !desc.isEmpty {
                                    Text(desc)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                        .lineLimit(1)
                                }
                            }
                        }
                    }
                    .disabled(isCreating)
                }
            }
            .navigationTitle("选择角色")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                }
            }
        }
    }
}
