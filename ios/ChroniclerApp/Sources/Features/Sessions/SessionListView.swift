import SwiftUI

struct SessionListView: View {
    @Environment(AppState.self) private var appState

    @State private var navigationPath: [SessionMeta] = []
    @State private var showNewChatPicker: Bool = false

    var body: some View {
        NavigationStack(path: $navigationPath) {
            Group {
                if appState.sessions.isEmpty && !appState.isRefreshing {
                    ContentUnavailableView {
                        Label("还没有对话", systemImage: "bubble.left.and.bubble.right")
                    } description: {
                        Text("去角色库选一位角色，或点右上角新建一段故事。")
                    } actions: {
                        Button("开始新对话") {
                            if appState.characters.isEmpty {
                                appState.selectedTab = 1
                            } else {
                                showNewChatPicker = true
                            }
                        }
                        .buttonStyle(.borderedProminent)
                    }
                } else {
                    List {
                        ForEach(appState.sessions) { session in
                            NavigationLink(value: session) {
                                SessionRowView(session: session)
                            }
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

private struct SessionRowView: View {
    @Environment(AppState.self) private var appState
    let session: SessionMeta

    private var primaryCharacter: Character? {
        guard let firstId = session.characterIds.first else { return nil }
        return appState.character(for: firstId)
    }

    var body: some View {
        HStack(spacing: 12) {
            AuthenticatedImage(
                urlString: primaryCharacter?.avatarUrl,
                client: appState.client,
                fallbackLetter: primaryCharacter?.name ?? session.title
            )
            .frame(width: 48, height: 48)
            .clipShape(Circle())

            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(session.title)
                        .font(.headline)
                        .lineLimit(1)
                    Spacer()
                    Text("\(session.turnCount) 条")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                Text(session.preview.isEmpty ? "新对话" : session.preview)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
            }
        }
        .padding(.vertical, 4)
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
                            AuthenticatedImage(
                                urlString: char.avatarUrl,
                                client: appState.client,
                                fallbackLetter: char.name
                            )
                            .frame(width: 42, height: 42)
                            .clipShape(Circle())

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
