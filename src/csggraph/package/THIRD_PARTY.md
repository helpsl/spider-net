# Third-party code

The build fetches these; their sources are not in this repository.

| Library | Version | Licence | Used for |
|---|---|---|---|
| [OpenCASCADE](https://github.com/Open-Cascade-SAS/OCCT) | 7.8.1 | LGPL 2.1, with the Open CASCADE exception 1.0 | solids, booleans, meshing |
| [nlohmann/json](https://github.com/nlohmann/json) | 3.12.0 | MIT | reading and writing graphs |

`cmake/opencascade.patch` changes OpenCASCADE's own build files, and is under OpenCASCADE's licence, not CsgGraph's.

**If you distribute a program with CsgGraph in it**, OpenCASCADE's licence asks you, in short, to say that you use it,
to pass on its licence, and to let people replace it with their own build of it. Linking it as shared libraries, as
this build does, is the simple way to allow that. The build collects the licence texts in `data/licences` and lists
them in `attributions.md`, in the build folder. The licence itself is what counts, not this summary.

**The WebAssembly package** has OpenCASCADE inside its one module. Whoever serves it passes on the licence texts that
are in the package, says that it uses OpenCASCADE, and points to the sources it was built from: this repository, which
builds the same module with a changed OpenCASCADE too (`-DFETCHCONTENT_SOURCE_DIR_OPENCASCADE=...`).
