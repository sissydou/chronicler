import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

struct LibraryView: View {
    @Environment(AppState.self) private var appState

    @State private var searchText: String = ""
    @State private var selectedCharacter: Character?
    @State private var showFileImporter: Bool = false
    @State private var selectedPhotoItem: PhotosPickerItem?
    @State private var isImporting: Bool = false
    @State private var importError: String?

    private var filteredCharacters: [Character] {
        let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return appState.characters }
        return appState.characters.filter { c in
            c.name.lowercased().contains(q)
                || (c.description?.lowercased().contains(q) ?? false)
                || (c.tags?.contains(where: { $0.lowercased().contains(q) }) ?? false)
        }
    }

    var body: some View {
        NavigationStack {
            Group {
                if appState.characters.isEmpty && !appState.isRefreshing {
                    ContentUnavailableView {
                        Label("还没有角色卡", systemImage: "person.crop.rectangle.stack")
                    } description: {
                        Text("点击右上角导入 PNG（v2/v3）或 JSON 角色卡，也可在 Mac 浏览器导入后下拉同步。")
                    } actions: {
                        Button("从文件导入角色卡") {
                            showFileImporter = true
                        }
                        .buttonStyle(.borderedProminent)
                    }
                } else {
                    List {
                        ForEach(filteredCharacters) { character in
                            Button {
                                selectedCharacter = character
                            } label: {
                                HStack(spacing: 12) {
                                    AuthenticatedImage(
                                        urlString: character.avatarUrl,
                                        client: appState.client,
                                        fallbackLetter: character.name
                                    )
                                    .frame(width: 54, height: 54)
                                    .clipShape(RoundedRectangle(cornerRadius: 12))

                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(character.name)
                                            .font(.headline)
                                            .foregroundStyle(.primary)
                                        if let desc = character.description, !desc.isEmpty {
                                            Text(desc)
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                                .lineLimit(2)
                                        }
                                        if let tags = character.tags, !tags.isEmpty {
                                            Text(tags.prefix(3).joined(separator: " · "))
                                                .font(.caption2)
                                                .foregroundStyle(Color.emeraldAccent)
                                        }
                                    }
                                    Spacer()
                                    Image(systemName: "chevron.right")
                                        .font(.caption)
                                        .foregroundStyle(.tertiary)
                                }
                                .padding(.vertical, 2)
                            }
                            .swipeActions(edge: .trailing) {
                                Button(role: .destructive) {
                                    Task { await deleteCharacter(character) }
                                } label: {
                                    Label("删除", systemImage: "trash")
                                }
                            }
                        }
                    }
                    .listStyle(.insetGrouped)
                    .refreshable {
                        await appState.refreshAll()
                    }
                }
            }
            .navigationTitle("角色库")
            .searchable(text: $searchText, prompt: "搜索角色名或标签")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    if isImporting {
                        ProgressView()
                    } else {
                        Menu {
                            Button {
                                showFileImporter = true
                            } label: {
                                Label("从文件导入 (PNG / JSON)", systemImage: "doc.badge.plus")
                            }
                            PhotosPicker(selection: $selectedPhotoItem, matching: .images) {
                                Label("从相册导入 PNG 角色卡", systemImage: "photo.badge.plus")
                            }
                        } label: {
                            Image(systemName: "plus")
                        }
                    }
                }
            }
            .fileImporter(
                isPresented: $showFileImporter,
                allowedContentTypes: [.png, .json],
                allowsMultipleSelection: false
            ) { result in
                Task { await handleFileImport(result) }
            }
            .onChange(of: selectedPhotoItem) { _, newItem in
                guard let newItem else { return }
                Task { await handlePhotoImport(newItem) }
            }
            .sheet(item: $selectedCharacter) { char in
                CharacterDetailSheet(character: char)
            }
            .alert("导入失败", isPresented: Binding(
                get: { importError != nil },
                set: { if !$0 { importError = nil } }
            )) {
                Button("好", role: .cancel) {}
            } message: {
                Text(importError ?? "")
            }
        }
    }

    private func handleFileImport(_ result: Result<[URL], Error>) async {
        guard let client = appState.client else { return }
        isImporting = true
        defer { isImporting = false }
        do {
            let urls = try result.get()
            guard let url = urls.first else { return }
            let accessed = url.startAccessingSecurityScopedResource()
            defer { if accessed { url.stopAccessingSecurityScopedResource() } }
            let data = try Data(contentsOf: url)
            let isJson = url.pathExtension.lowercased() == "json"
            let imported = try await client.importCharacterCard(
                data: data,
                filename: url.lastPathComponent,
                mimeType: isJson ? "application/json" : "image/png"
            )
            await appState.refreshAll()
            selectedCharacter = imported
            Haptics.success()
        } catch {
            importError = error.localizedDescription
            Haptics.error()
        }
    }

    private func handlePhotoImport(_ item: PhotosPickerItem) async {
        guard let client = appState.client else { return }
        isImporting = true
        defer {
            isImporting = false
            selectedPhotoItem = nil
        }
        do {
            guard let data = try await item.loadTransferable(type: Data.self) else {
                throw ChroniclerError.decoding("无法读取图片数据")
            }
            let imported = try await client.importCharacterCard(
                data: data,
                filename: "card.png",
                mimeType: "image/png"
            )
            await appState.refreshAll()
            selectedCharacter = imported
            Haptics.success()
        } catch {
            importError = "该图片不含角色卡元数据，或格式不支持：\(error.localizedDescription)"
            Haptics.error()
        }
    }

    private func deleteCharacter(_ char: Character) async {
        guard let client = appState.client else { return }
        try? await client.deleteCharacter(id: char.id)
        await appState.refreshAll()
    }
}

struct CharacterDetailSheet: View {
    @Environment(AppState.self) private var appState
    @Environment(\.dismiss) private var dismiss

    let character: Character
    @State private var greetingIndex: Int = 0
    @State private var isStarting: Bool = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    HStack(spacing: 14) {
                        AuthenticatedImage(
                            urlString: character.avatarUrl,
                            client: appState.client,
                            fallbackLetter: character.name
                        )
                        .frame(width: 84, height: 84)
                        .clipShape(RoundedRectangle(cornerRadius: 16))

                        VStack(alignment: .leading, spacing: 6) {
                            Text(character.name)
                                .font(.title2.bold())
                            if let tags = character.tags, !tags.isEmpty {
                                Text(tags.joined(separator: " · "))
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }
                        Spacer()
                    }

                    if let desc = character.description, !desc.isEmpty {
                        VStack(alignment: .leading, spacing: 4) {
                            Text("简介")
                                .font(.caption.bold())
                                .foregroundStyle(.secondary)
                            Text(desc)
                                .font(.subheadline)
                        }
                    }

                    if let scenario = character.scenario, !scenario.isEmpty {
                        VStack(alignment: .leading, spacing: 4) {
                            Text("场景设定")
                                .font(.caption.bold())
                                .foregroundStyle(.secondary)
                            Text(scenario)
                                .font(.subheadline)
                        }
                    }

                    if let greetings = character.greetings, !greetings.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                Text("开场白选择")
                                    .font(.caption.bold())
                                    .foregroundStyle(.secondary)
                                Spacer()
                                if greetings.count > 1 {
                                    Stepper("第 \(greetingIndex + 1) / \(greetings.count) 条", value: $greetingIndex, in: 0...(greetings.count - 1))
                                        .labelsHidden()
                                    Text("\(greetingIndex + 1) / \(greetings.count)")
                                        .font(.caption.monospacedDigit())
                                        .foregroundStyle(.secondary)
                                }
                            }
                            Text(greetings[min(greetingIndex, greetings.count - 1)])
                                .font(.footnote)
                                .padding(12)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(Color.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
                        }
                    }

                    if let errorMessage {
                        Text(errorMessage)
                            .font(.footnote)
                            .foregroundStyle(.red)
                    }
                }
                .padding()
            }
            .navigationTitle("角色详情")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button {
                        Task { await startChat() }
                    } label: {
                        if isStarting {
                            ProgressView()
                        } else {
                            Text("开始对话")
                                .fontWeight(.semibold)
                        }
                    }
                    .disabled(isStarting)
                }
            }
        }
    }

    private func startChat() async {
        isStarting = true
        defer { isStarting = false }
        do {
            let session = try await appState.startNewSession(character: character, greetingIndex: greetingIndex)
            appState.activeSessionToOpen = session
            appState.selectedTab = 0
            Haptics.success()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
            Haptics.error()
        }
    }
}
