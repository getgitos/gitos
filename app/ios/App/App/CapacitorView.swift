import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> GitosBridgeViewController {
        GitosBridgeViewController()
    }

    public func updateUIViewController(_ vc: GitosBridgeViewController, context: Context) {}
}
