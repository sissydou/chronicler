import SwiftUI

struct SettingsView: View {
    @Environment(AppState.self) private var appState

    @State private var showAddProvider: Bool = false
    @State private var editingProvider: ProviderEntry?
    @State private var showAddPersona: Bool = false
    @State private var editingPersona: UserPersona?
    @State private var showDisconnectAlert: Bool = false
    @State private var saveError: String?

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

    private let pacingModes: [(String, String)] = [
        ("off", "关闭"),
        ("gentle", "舒缓 (Gentle)"),
        ("lively", "活跃 (Lively)"),
    ]

    private let proactiveModes: [(String, String)] = [
        ("off", "关闭"),
        ("passive", "空闲时主动 (Passive)"),
        ("aggressive", "积极主动 (Aggressive)"),
    ]

    private let idleWaitOptions: [(Int, String)] = [
        (180, "3 分钟"),
        (600, "10 分钟"),
        (1800, "30 分钟"),
        (7200, "2 小时"),
    ]

    var body: some View {
        NavigationStack {
            List {
                // Appearance (local device preference)
                Section("外观") {
                    Picker("主题模式", selection: Binding(
                        get: { appState.appearanceMode },
                        set: { appState.appearanceMode = $0 }
                    )) {
                        Text("跟随系统").tag("system")
                        Text("深色酒馆").tag("dark")
                        Text("浅色").tag("light")
                    }
                    .pickerStyle(.segmented)
                }

                // Server Status
                Section("服务器状态") {
                    LabeledContent("地址", value: appState.serverURL)
                        .lineLimit(1)
                    if let h = appState.health {
                        LabeledContent("服务端版本", value: "v\(h.version)")
                        LabeledContent("记忆引擎 (YantrikDB)") {
                            HStack(spacing: 6) {
                                Circle()
                                    .fill(h.yantrikdb.connected ? Color.green : Color.orange)
                                    .frame(width: 8, height: 8)
                                Text(h.yantrikdb.connected ? "已连接 (\(h.yantrikdb.mode))" : "未连接 (\(h.yantrikdb.mode))")
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                    Button {
                        Task { await appState.refreshAll() }
                    } label: {
                        Label("刷新服务端状态与配置", systemImage: "arrow.clockwise")
                    }
                }

                // Active Model & Providers
                if let cfg = appState.config {
                    let realProviders = cfg.providers.filter { $0.kind != "mock" }

                    Section {
                        if cfg.providers.isEmpty {
                            Text("尚未配置模型供应商，请点击下方添加，或在 Mac Web 端刷新一次自动同步。")
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                        } else {
                            ForEach(cfg.providers) { provider in
                                HStack {
                                    Button {
                                        Task { await setActiveProvider(provider.id) }
                                    } label: {
                                        HStack {
                                            VStack(alignment: .leading, spacing: 2) {
                                                Text(provider.label)
                                                    .font(.headline)
                                                    .foregroundStyle(.primary)
                                                Text("\(provider.model) · \(provider.kind)")
                                                    .font(.caption)
                                                    .foregroundStyle(.secondary)
                                            }
                                            Spacer()
                                            if cfg.activeProviderId == provider.id {
                                                Image(systemName: "checkmark.circle.fill")
                                                    .foregroundStyle(Color.emeraldAccent)
                                            }
                                        }
                                    }
                                    Button {
                                        editingProvider = provider
                                    } label: {
                                        Image(systemName: "info.circle")
                                            .foregroundStyle(.secondary)
                                    }
                                    .buttonStyle(.plain)
                                    .padding(.leading, 6)
                                }
                                .swipeActions(edge: .trailing) {
                                    if provider.kind != "mock" {
                                        Button(role: .destructive) {
                                            Task { await deleteProvider(provider.id) }
                                        } label: {
                                            Label("删除", systemImage: "trash")
                                        }
                                    }
                                }
                            }
                        }

                        if !realProviders.isEmpty {
                            Picker("后台记忆抽取模型", selection: Binding(
                                get: { cfg.extractionProviderId ?? "" },
                                set: { val in
                                    Task { await updateFlag { $0.extractionProviderId = val.isEmpty ? nil : val } }
                                }
                            )) {
                                Text("与对话模型相同").tag("")
                                ForEach(realProviders) { p in
                                    Text("\(p.label) (\(p.model))").tag(p.id)
                                }
                            }
                        }

                        Button {
                            showAddProvider = true
                        } label: {
                            Label("添加模型供应商", systemImage: "plus.circle")
                        }
                    } header: {
                        Text("模型供应商（Web / iOS 双向同步）")
                    } footer: {
                        Text("这里与 Web 端共用服务端的 server-config.json，任意一端修改后另一端刷新即可生效。")
                    }

                    // Personas (full CRUD)
                    Section("人设库 (Persona)") {
                        let personas = cfg.userPersonas ?? []
                        ForEach(personas) { persona in
                            HStack {
                                Button {
                                    Task { await setActivePersona(persona.id) }
                                } label: {
                                    HStack {
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(persona.name)
                                                .foregroundStyle(.primary)
                                            if let desc = persona.description, !desc.isEmpty {
                                                Text(desc)
                                                    .font(.caption)
                                                    .foregroundStyle(.secondary)
                                                    .lineLimit(1)
                                            }
                                        }
                                        Spacer()
                                        if cfg.activePersonaId == persona.id {
                                            Image(systemName: "checkmark")
                                                .foregroundStyle(Color.emeraldAccent)
                                        }
                                    }
                                }
                                Button {
                                    editingPersona = persona
                                } label: {
                                    Image(systemName: "pencil")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                .buttonStyle(.plain)
                                .padding(.leading, 6)
                            }
                            .swipeActions(edge: .trailing) {
                                if personas.count > 1 {
                                    Button(role: .destructive) {
                                        Task { await deletePersona(persona.id) }
                                    } label: {
                                        Label("删除", systemImage: "trash")
                                    }
                                }
                            }
                        }

                        Button {
                            showAddPersona = true
                        } label: {
                            Label("新增人设", systemImage: "person.badge.plus")
                        }
                    }

                    // Story & Memory Switches (parity with Web StoryTab)
                    Section("故事与记忆引擎") {
                        Toggle("场景状态追踪", isOn: Binding(
                            get: { cfg.sceneTracking ?? true },
                            set: { val in Task { await updateFlag { $0.sceneTracking = val } } }
                        ))
                        Toggle("后果账本 (Consequences)", isOn: Binding(
                            get: { cfg.consequences ?? true },
                            set: { val in Task { await updateFlag { $0.consequences = val } } }
                        ))
                        Toggle("长对话章节摘要", isOn: Binding(
                            get: { cfg.storySummary ?? true },
                            set: { val in Task { await updateFlag { $0.storySummary = val } } }
                        ))
                        Toggle("核心特质具象化 (Enact Traits)", isOn: Binding(
                            get: { cfg.enactTraits ?? false },
                            set: { val in Task { await updateFlag { $0.enactTraits = val } } }
                        ))

                        Picker("叙事节奏 (Pacing)", selection: Binding(
                            get: { cfg.pacing ?? "gentle" },
                            set: { val in Task { await updateFlag { $0.pacing = val } } }
                        )) {
                            ForEach(pacingModes, id: \.0) { id, label in
                                Text(label).tag(id)
                            }
                        }

                        Picker("角色主动发起", selection: Binding(
                            get: { cfg.proactiveMode ?? "off" },
                            set: { val in Task { await updateFlag { $0.proactiveMode = val } } }
                        )) {
                            ForEach(proactiveModes, id: \.0) { id, label in
                                Text(label).tag(id)
                            }
                        }

                        if (cfg.proactiveMode ?? "off") == "passive" {
                            Picker("空闲触发时间", selection: Binding(
                                get: { cfg.proactiveIdleSeconds ?? 180 },
                                set: { val in Task { await updateFlag { $0.proactiveIdleSeconds = val } } }
                            )) {
                                ForEach(idleWaitOptions, id: \.0) { secs, label in
                                    Text(label).tag(secs)
                                }
                            }
                        }
                    }

                    // Defaults for new sessions
                    Section("新对话默认风格") {
                        Picker("默认采样预设", selection: Binding(
                            get: { cfg.defaultPresetId ?? "slow_burn" },
                            set: { val in Task { await updateFlag { $0.defaultPresetId = val } } }
                        )) {
                            ForEach(presets, id: \.0) { id, label in
                                Text(label).tag(id)
                            }
                        }

                        Picker("默认场景张力", selection: Binding(
                            get: { cfg.defaultIntensityId ?? "neutral" },
                            set: { val in Task { await updateFlag { $0.defaultIntensityId = val } } }
                        )) {
                            ForEach(intensities, id: \.0) { id, label in
                                Text(label).tag(id)
                            }
                        }
                    }
                }

                if let saveError {
                    Section {
                        Text(saveError)
                            .foregroundStyle(.red)
                            .font(.footnote)
                    }
                }

                Section {
                    Button(role: .destructive) {
                        showDisconnectAlert = true
                    } label: {
                        Label("切换服务器 / 退出登录", systemImage: "rectangle.portrait.and.arrow.right")
                    }
                }
            }
            .navigationTitle("设置")
            .refreshable {
                await appState.refreshAll()
            }
            .sheet(isPresented: $showAddProvider) {
                ProviderEditorSheet(existing: nil) { entry in
                    Task { await saveProvider(entry) }
                }
            }
            .sheet(item: $editingProvider) { provider in
                ProviderEditorSheet(existing: provider) { entry in
                    Task { await saveProvider(entry) }
                }
            }
            .sheet(isPresented: $showAddPersona) {
                PersonaEditorSheet(existing: nil) { persona in
                    Task { await savePersona(persona) }
                }
            }
            .sheet(item: $editingPersona) { persona in
                PersonaEditorSheet(existing: persona) { updated in
                    Task { await savePersona(updated) }
                }
            }
            .alert("断开当前服务器？", isPresented: $showDisconnectAlert) {
                Button("取消", role: .cancel) {}
                Button("断开", role: .destructive) {
                    appState.disconnect()
                }
            } message: {
                Text("不会删除服务端上的任何聊天记录，重新输入地址和 Token 即可恢复。")
            }
        }
    }

    private func setActiveProvider(_ id: String) async {
        await updateFlag { $0.activeProviderId = id }
    }

    private func deleteProvider(_ id: String) async {
        await updateFlag { cfg in
            cfg.providers.removeAll { $0.id == id }
            if cfg.activeProviderId == id {
                cfg.activeProviderId = cfg.providers.first(where: { $0.kind != "mock" })?.id ?? cfg.providers.first?.id
            }
            if cfg.extractionProviderId == id {
                cfg.extractionProviderId = nil
            }
        }
    }

    private func setActivePersona(_ id: String) async {
        await updateFlag { $0.activePersonaId = id }
    }

    private func savePersona(_ persona: UserPersona) async {
        await updateFlag { cfg in
            var list = cfg.userPersonas ?? []
            if let idx = list.firstIndex(where: { $0.id == persona.id }) {
                list[idx] = persona
            } else {
                list.append(persona)
            }
            cfg.userPersonas = list
            if cfg.activePersonaId == nil {
                cfg.activePersonaId = persona.id
            }
        }
    }

    private func deletePersona(_ id: String) async {
        await updateFlag { cfg in
            var list = cfg.userPersonas ?? []
            list.removeAll { $0.id == id }
            cfg.userPersonas = list
            if cfg.activePersonaId == id {
                cfg.activePersonaId = list.first?.id
            }
        }
    }

    private func saveProvider(_ entry: ProviderEntry) async {
        await updateFlag { cfg in
            if let idx = cfg.providers.firstIndex(where: { $0.id == entry.id }) {
                cfg.providers[idx] = entry
            } else {
                cfg.providers.append(entry)
                if cfg.activeProviderId == nil || cfg.activeProviderId == "mock" || cfg.activeProviderId?.isEmpty == true {
                    cfg.activeProviderId = entry.id
                }
            }
        }
    }

    private func updateFlag(_ mutate: (inout ServerConfig) -> Void) async {
        guard let client = appState.client, var cfg = appState.config else { return }
        mutate(&cfg)
        saveError = nil
        do {
            let updated = try await client.updateConfig(cfg)
            appState.config = updated
            if let h = try? await client.health() {
                appState.health = h
            }
            Haptics.light()
        } catch {
            saveError = error.localizedDescription
            Haptics.error()
        }
    }
}

private struct PersonaEditorSheet: View {
    @Environment(\.dismiss) private var dismiss

    let existing: UserPersona?
    let onSave: (UserPersona) -> Void

    @State private var name: String = ""
    @State private var descriptionText: String = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("基本信息") {
                    TextField("称呼 / 名字", text: $name)
                }
                Section("人设简介（可选）") {
                    TextEditor(text: $descriptionText)
                        .frame(minHeight: 100)
                }
            }
            .navigationTitle(existing == nil ? "新增人设" : "编辑人设")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") {
                        let trimmedName = name.trimmingCharacters(in: .whitespacesAndNewlines)
                        let trimmedDesc = descriptionText.trimmingCharacters(in: .whitespacesAndNewlines)
                        let p = UserPersona(
                            id: existing?.id ?? "persona-\(UUID().uuidString.prefix(8))",
                            name: trimmedName,
                            description: trimmedDesc.isEmpty ? nil : trimmedDesc
                        )
                        onSave(p)
                        dismiss()
                    }
                    .fontWeight(.semibold)
                    .disabled(name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .onAppear {
                if let e = existing {
                    name = e.name
                    descriptionText = e.description ?? ""
                }
            }
        }
    }
}

private struct ProviderEditorSheet: View {
    @Environment(\.dismiss) private var dismiss

    let existing: ProviderEntry?
    let onSave: (ProviderEntry) -> Void

    @State private var label: String = ""
    @State private var kind: String = "openai-compat"
    @State private var baseUrl: String = "https://api.openai.com/v1"
    @State private var model: String = ""
    @State private var apiKey: String = ""
    @State private var maxTokens: Int = 1024
    @State private var disableThinking: Bool = false
    @State private var supportsVision: Bool = false

    private let kinds: [(String, String)] = [
        ("openai-compat", "OpenAI 兼容 / OpenRouter / DeepSeek"),
        ("anthropic", "Anthropic (Claude 原生)"),
        ("gemini", "Google Gemini"),
        ("ollama", "Ollama 本地模型"),
    ]

    var body: some View {
        NavigationStack {
            Form {
                Section("基本配置") {
                    TextField("显示名称（如 Claude / DeepSeek）", text: $label)
                    Picker("协议类型", selection: $kind) {
                        ForEach(kinds, id: \.0) { id, name in
                            Text(name).tag(id)
                        }
                    }
                    TextField("Base URL", text: $baseUrl)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    TextField("模型名称（如 claude-sonnet-4-20250514）", text: $model)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                }

                Section {
                    SecureField(
                        existing?.hasApiKey == true
                            ? "已保存（尾号 \(existing?.apiKeyLast4 ?? "****")），留空则保持不变"
                            : "输入 API Key",
                        text: $apiKey
                    )
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                } header: {
                    Text("API Key")
                }

                Section("参数") {
                    Stepper("最大回复 Token：\(maxTokens)", value: $maxTokens, in: 256...16384, step: 256)
                    Toggle("关闭隐藏思考 (Disable Thinking)", isOn: $disableThinking)
                    Toggle("支持图片识图 (Vision)", isOn: $supportsVision)
                }
            }
            .navigationTitle(existing == nil ? "添加模型" : "编辑模型")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") {
                        let entry = ProviderEntry(
                            id: existing?.id ?? "prov-\(UUID().uuidString.prefix(8))",
                            kind: kind,
                            label: label.isEmpty ? model : label,
                            baseUrl: baseUrl.isEmpty ? nil : baseUrl,
                            apiKey: apiKey.isEmpty ? nil : apiKey,
                            hasApiKey: existing?.hasApiKey,
                            apiKeyLast4: existing?.apiKeyLast4,
                            model: model,
                            disableThinking: disableThinking,
                            temperature: existing?.temperature,
                            topP: existing?.topP,
                            maxResponseTokens: maxTokens,
                            supportsVision: supportsVision
                        )
                        onSave(entry)
                        dismiss()
                    }
                    .fontWeight(.semibold)
                    .disabled(model.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .onAppear {
                if let e = existing {
                    label = e.label
                    kind = e.kind
                    baseUrl = e.baseUrl ?? ""
                    model = e.model
                    maxTokens = e.maxResponseTokens ?? 1024
                    disableThinking = e.disableThinking ?? false
                    supportsVision = e.supportsVision ?? false
                }
            }
        }
    }
}
