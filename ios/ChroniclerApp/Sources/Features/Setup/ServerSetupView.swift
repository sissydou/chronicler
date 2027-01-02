import SwiftUI

struct ServerSetupView: View {
    @Environment(AppState.self) private var appState

    @State private var urlInput: String = ""
    @State private var tokenInput: String = ""
    @State private var showToken: Bool = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(spacing: 10) {
                            Image(systemName: "book.pages.fill")
                                .font(.title)
                                .foregroundStyle(Color.emeraldAccent)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Chronicler 酒馆")
                                    .font(.title3.bold())
                                Text("原生 SwiftUI 客户端 · 长期记忆角色扮演")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                    .padding(.vertical, 6)
                }

                Section {
                    TextField("https://your-mac.tailxxxx.ts.net", text: $urlInput)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .textContentType(.URL)

                    HStack {
                        Group {
                            if showToken {
                                TextField("Bearer Token（对应 CHRONICLER_API_TOKEN）", text: $tokenInput)
                            } else {
                                SecureField("Bearer Token（对应 CHRONICLER_API_TOKEN）", text: $tokenInput)
                            }
                        }
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()

                        Button {
                            showToken.toggle()
                        } label: {
                            Image(systemName: showToken ? "eye.slash" : "eye")
                                .foregroundStyle(.secondary)
                        }
                        .buttonStyle(.plain)
                    }
                } header: {
                    Text("连接到自托管后端")
                } footer: {
                    Text("推荐在 Mac 上通过 Tailscale Serve 暴露 HTTPS 地址；本机模拟器可直接填 http://127.0.0.1:3001。")
                }

                if let err = appState.connectionError {
                    Section {
                        Label(err, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(.red)
                            .font(.footnote)
                    }
                }

                Section {
                    Button {
                        Task {
                            await appState.connect(url: urlInput, token: tokenInput, persist: true)
                        }
                    } label: {
                        HStack {
                            Spacer()
                            if appState.isConnecting {
                                ProgressView()
                                    .padding(.trailing, 6)
                                Text("正在连接…")
                            } else {
                                Text("测试并连接")
                                    .fontWeight(.semibold)
                            }
                            Spacer()
                        }
                    }
                    .disabled(urlInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || appState.isConnecting)
                }
            }
            .navigationTitle("服务器配置")
            .onAppear {
                if urlInput.isEmpty {
                    urlInput = appState.serverURL.isEmpty ? "http://127.0.0.1:3001" : appState.serverURL
                }
                if tokenInput.isEmpty {
                    tokenInput = appState.apiToken
                }
            }
        }
    }
}
