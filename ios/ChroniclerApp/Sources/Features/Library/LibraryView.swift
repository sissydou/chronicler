import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

struct LibraryView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.colorScheme) private var colorScheme

    @State private var searchText: String = ""
    @State private var selectedCharacter: Character?
    @State private var showFileImporter: Bool = false
    @State private var selectedPhotoItem: PhotosPickerItem?
    @State private var isImporting: Bool = false
    @State private var importError: String?

    private let columns = [
        GridItem(.flexible(), spacing: 14),
        GridItem(.flexible(), spacing: 14),
    ]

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
                        .tint(ChroniclerTheme.boxDark)
                    }
                } else {
                    ScrollView {
                        LazyVGrid(columns: columns, spacing: 14) {
                            ForEach(filteredCharacters) { character in
                                CharacterGridCard(
                                    character: character,
                                    client: appState.client,
                                    onTap: { selectedCharacter = character },
                                    onDelete: { Task { await deleteCharacter(character) } }
                                )
                            }
                        }
                        .padding(.horizontal, 14)
                        .padding(.top, 10)
                        .padding(.bottom, 28)
                    }
                    .background(ChroniclerTheme.pageBackground(for: colorScheme))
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
                                .fontWeight(.bold)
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

/// Web `.e-card`: coloured halftone portrait header + crisp panel info footer
private struct CharacterGridCard: View {
    @Environment(\.colorScheme) private var colorScheme

    let character: Character
    let client: APIClient?
    let onTap: () -> Void
    let onDelete: () -> Void

    private var accentColor: Color {
        ChroniclerTheme.color(for: character)
    }

    var body: some View {
        Button(action: onTap) {
            VStack(alignment: .leading, spacing: 0) {
                // Coloured halftone stage backdrop + portrait
                ZStack {
                    accentColor
                    HalftoneDotOverlay(dotColor: .black.opacity(0.08), spacing: 14, dotRadius: 1.5)

                    AuthenticatedImage(
                        urlString: character.avatarUrl,
                        client: client,
                        fallbackLetter: character.name
                    )
                    .frame(width: 96, height: 126)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .overlay(
                        RoundedRectangle(cornerRadius: 12)
                            .stroke(Color.white, lineWidth: 3.5)
                    )
                    .rotationEffect(.degrees(-2))
                    .shadow(color: .black.opacity(0.2), radius: 8, y: 4)
                }
                .frame(height: 156)
                .clipped()

                // Crisp footer panel
                VStack(alignment: .leading, spacing: 4) {
                    Text(character.name)
                        .font(.system(size: 16, weight: .black))
                        .foregroundStyle(ChroniclerTheme.primaryInk(for: colorScheme))
                        .lineLimit(1)

                    if let desc = character.description, !desc.isEmpty {
                        Text(desc)
                            .font(.caption)
                            .foregroundStyle(ChroniclerTheme.mutedInk(for: colorScheme))
                            .lineLimit(2)
                            .frame(minHeight: 30, alignment: .topLeading)
                    } else {
                        Spacer(minLength: 30)
                    }
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(ChroniclerTheme.panelBackground(for: colorScheme))
            }
            .clipShape(RoundedRectangle(cornerRadius: 18))
            .shadow(color: .black.opacity(colorScheme == .dark ? 0.28 : 0.07), radius: 10, y: 4)
        }
        .buttonStyle(.plain)
        .contextMenu {
            Button(action: onTap) {
                Label("查看详情 / 开聊", systemImage: "bubble.left.fill")
            }
            Button(role: .destructive, action: onDelete) {
                Label("删除角色", systemImage: "trash")
            }
        }
    }
}

struct CharacterDetailSheet: View {
    @Environment(AppState.self) private var appState
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.dismiss) private var dismiss

    let character: Character
    @State private var greetingIndex: Int = 0
    @State private var isStarting: Bool = false
    @State private var errorMessage: String?

    private var accentColor: Color {
        ChroniclerTheme.color(for: character)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    // Coloured hero banner
                    ZStack(alignment: .bottomLeading) {
                        accentColor
                            .overlay(HalftoneDotOverlay())
                            .clipShape(SlantedBottomShape(drop: 20))

                        HStack(alignment: .bottom, spacing: 16) {
                            AuthenticatedImage(
                                urlString: character.avatarUrl,
                                client: appState.client,
                                fallbackLetter: character.name
                            )
                            .frame(width: 92, height: 124)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                            .overlay(
                                RoundedRectangle(cornerRadius: 12)
                                    .stroke(Color.white, lineWidth: 4)
                            )
                            .rotationEffect(.degrees(-2))
                            .shadow(color: .black.opacity(0.24), radius: 10, y: 5)

                            VStack(alignment: .leading, spacing: 6) {
                                Text(character.name)
                                    .font(.title2.weight(.black))
                                    .foregroundStyle(ChroniclerTheme.cardInk)
                                if let tags = character.tags, !tags.isEmpty {
                                    Text(tags.prefix(4).joined(separator: " · "))
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(ChroniclerTheme.cardInk.opacity(0.8))
                                }
                            }
                            .padding(.bottom, 12)
                            Spacer()
                        }
                        .padding(.horizontal, 18)
                        .padding(.top, 20)
                        .padding(.bottom, 22)
                    }

                    VStack(alignment: .leading, spacing: 16) {
                        if let desc = character.description, !desc.isEmpty {
                            VStack(alignment: .leading, spacing: 6) {
                                Text("简介")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(ChroniclerTheme.mutedInk(for: colorScheme))
                                Text(desc)
                                    .font(.subheadline)
                                    .lineSpacing(4)
                            }
                        }

                        if let scenario = character.scenario, !scenario.isEmpty {
                            VStack(alignment: .leading, spacing: 6) {
                                Text("场景设定")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(ChroniclerTheme.mutedInk(for: colorScheme))
                                Text(scenario)
                                    .font(.subheadline)
                                    .lineSpacing(4)
                            }
                        }

                        if let greetings = character.greetings, !greetings.isEmpty {
                            VStack(alignment: .leading, spacing: 8) {
                                HStack {
                                    Text("开场白选择")
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(ChroniclerTheme.mutedInk(for: colorScheme))
                                    Spacer()
                                    if greetings.count > 1 {
                                        Stepper("第 \(greetingIndex + 1) 条", value: $greetingIndex, in: 0...(greetings.count - 1))
                                            .labelsHidden()
                                        Text("\(greetingIndex + 1) / \(greetings.count)")
                                            .font(.caption.monospacedDigit().weight(.bold))
                                            .foregroundStyle(ChroniclerTheme.mutedInk(for: colorScheme))
                                    }
                                }
                                Text(greetings[min(greetingIndex, greetings.count - 1)])
                                    .font(.footnote)
                                    .lineSpacing(4.5)
                                    .padding(14)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .background(
                                        ChroniclerTheme.panelBackground(for: colorScheme),
                                        in: RoundedRectangle(cornerRadius: 14)
                                    )
                            }
                        }

                        if let errorMessage {
                            Text(errorMessage)
                                .font(.footnote)
                                .foregroundStyle(.red)
                        }

                        Button {
                            Task { await startChat() }
                        } label: {
                            HStack {
                                Spacer()
                                if isStarting {
                                    ProgressView().tint(ChroniclerTheme.cardInk)
                                } else {
                                    Label("开始对话", systemImage: "bubble.left.fill")
                                        .font(.headline.weight(.black))
                                        .foregroundStyle(ChroniclerTheme.cardInk)
                                }
                                Spacer()
                            }
                            .frame(height: 50)
                            .background(ChroniclerTheme.mustardHot, in: RoundedRectangle(cornerRadius: 14))
                        }
                        .disabled(isStarting)
                        .padding(.top, 4)
                    }
                    .padding(.horizontal, 18)
                    .padding(.bottom, 24)
                }
            }
            .background(ChroniclerTheme.pageBackground(for: colorScheme))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭") { dismiss() }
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
