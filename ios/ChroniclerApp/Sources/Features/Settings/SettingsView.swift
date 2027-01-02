import SwiftUI

struct SettingsView: View {
    @Environment(AppState.self) private var appState

    @State private var showAddProvider: Bool = false
    @State private var editingProvider: ProviderEntry?
    @State private var showDisconnectAlert: Bool = false
    @State private var saveError: String?

    var body: some View {
        NavigationStack {
            List {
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
                        Label("刷新服务端状态", systemImage: "arrow.clockwise")
                    }
                }

                // Active Model & Providers
                if let cfg = appState.config {
                    Section {
                        if cfg.providers.isEmpty {
                            Text("尚未配置模型供应商，请点击下方添加。")
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                        } else {
                            ForEach(cfg.providers) { provider in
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
                                        Button {
                                            editingProvider = provider
                                        } label: {
                                            Image(systemName: "info.circle")
                                                .foregroundStyle(.secondary)
                                        }
                                        .buttonStyle(.plain)
                                    }
                                }
                            }
                        }
                        Button {
                            showAddProvider = true
                        } label: {
                            Label("添加模型供应商", systemImage: "plus.circle")
                        }
                    } header: {
                        Text("模型供应商（服务端托管）")
                    } footer: {
                        Text("API Key 保存在你自己的 Chronicler 服务端 server-config.json 中，不会同步给浏览器。")
                    }

                    // Personas
                    if let personas = cfg.userPersonas, !personas.isEmpty {
                        Section("默认人设 (Persona)") {
                            ForEach(personas) { persona in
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
                            }
                        }
                    }

                    // Story & Memory Switches
                    Section("记忆与叙事引擎") {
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

    private func setActivePersona(_ id: String) async {
        await updateFlag { $0.activePersonaId = id }
    }

    private func saveProvider(_ entry: ProviderEntry) async {
        await updateFlag { cfg in
            if let idx = cfg.providers.firstIndex(where: { $0.id == entry.id }) {
                cfg.providers[idx] = entry
            } else {
                cfg.providers.append(entry)
                if cfg.activeProviderId == nil || cfg.activeProviderId?.isEmpty == true {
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
                            disableThinking: existing?.disableThinking,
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
                    supportsVision = e.supportsVision ?? false
                }
            }
        }
    }
}
