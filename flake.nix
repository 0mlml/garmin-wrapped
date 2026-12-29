{
  description = "Make a year in review from your own Garmin Connect data";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "aarch64-darwin" ];
      each = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      packages = each (pkgs: {
        default = pkgs.python3Packages.buildPythonApplication {
          pname = "garmin-wrapped";
          version = "0.1.0";
          pyproject = true;
          src = self;
          build-system = [ pkgs.python3Packages.setuptools ];
          nativeCheckInputs = [ pkgs.python3Packages.unittestCheckHook ];
          __darwinAllowLocalNetworking = true;
          meta.mainProgram = "garmin-wrapped";
        };
      });
      devShells = each (pkgs: { default = pkgs.mkShell { packages = [ pkgs.python3 ]; }; });
    };
}
