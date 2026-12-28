import pathlib,re
p=pathlib.Path('bw/platform/sdl/knativeaudio.cpp'); s=p.read_text()
novo='''U32 KNativeAudioSDL::midiOutData(U32 wDevID, U8* buffer, U32 len) {
#ifdef __EMSCRIPTEN__
    EM_ASM({ if (window.parent.midiDoJogo) window.parent.midiDoJogo(Array.from(HEAPU8.subarray($0, $0 + $1))); }, buffer, len);
#endif
    return 0;
}'''
s,n=re.subn(r'U32 KNativeAudioSDL::midiOutData\([^)]*\)\s*\{\s*return 0;\s*\}',lambda m:novo,s)
assert n==1,'midiOutData mudou'
p.write_text('#ifdef __EMSCRIPTEN__\n#include <emscripten.h>\n#endif\n'+s)
