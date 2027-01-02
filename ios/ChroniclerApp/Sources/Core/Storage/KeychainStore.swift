import Foundation
import Security

enum KeychainStore {
    private static let service = "com.chronicler.ios"
    private static let urlAccount = "server_url"
    private static let tokenAccount = "api_token"

    static func save(serverURL: String, apiToken: String) {
        set(serverURL, for: urlAccount)
        set(apiToken, for: tokenAccount)
    }

    static func load() -> (serverURL: String, apiToken: String)? {
        guard let url = get(urlAccount), !url.isEmpty else { return nil }
        return (url, get(tokenAccount) ?? "")
    }

    static func clear() {
        delete(urlAccount)
        delete(tokenAccount)
    }

    private static func set(_ value: String, for account: String) {
        let data = Data(value.utf8)
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
        var attrs = query
        attrs[kSecValueData as String] = data
        attrs[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(attrs as CFDictionary, nil)
    }

    private static func get(_ account: String) -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess, let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private static func delete(_ account: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
    }
}
