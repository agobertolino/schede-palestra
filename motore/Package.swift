// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "Motore",
    products: [
        .library(name: "Motore", targets: ["Motore"]),
        .executable(name: "motore", targets: ["MotoreCLI"]),
    ],
    targets: [
        .target(name: "Motore"),
        .executableTarget(name: "MotoreCLI", dependencies: ["Motore"]),
        .testTarget(
            name: "MotoreTests",
            dependencies: ["Motore"],
            resources: [.copy("Casi")]
        ),
    ]
)
