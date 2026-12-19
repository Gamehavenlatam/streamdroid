# StreamDroid notices

StreamDroid is distributed under [GPL-3.0-only](LICENSE).

The MacroPads action model and execution logic in `desktop/src/actions.rs` and the Windows input backend in `desktop/src/platform.rs` are derived from [Homedroid Desktop](https://github.com/Lum1n0us2/homedroid/tree/c6e40fad89df0003583962918c30fd577f45fec4/desktop) by Sudipta Goswami and Homedroid contributors, originally developed at [sudiptacmd/homedroid](https://github.com/sudiptacmd/homedroid). Changes made for StreamDroid on 2026-12-19 include removal of camera and shell-command support, a five-second sequence delay budget, and integration with PC-owned layouts. The Android client, layout editor, monitoring, pairing and transport are separate implementations. No Homedroid server or external hosting service is required.

- [Lucide](https://lucide.dev/) line icons are embedded in `web/icons.js`. See [LUCIDE-LICENSE](LUCIDE-LICENSE).
- [Lucian UX/UI Prompt #435](https://lucianlabs.dev/uxui-prompt/#435) and shared theme tokens are adapted in `web/toast.js`, `web/toast.css` and `web/tokens.css`. The original author and MIT notice are retained below.
- The Android package bundles the Kotlin standard library. The Windows build uses the crates in [Cargo.lock](desktop/Cargo.lock). See [binary notices](downloads/THIRD-PARTY.txt).

## MIT License for the Lucian elements

Copyright (c) 2026 Seokwoooo

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
