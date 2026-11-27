#todo: allow env vars and .env files

import argparse

#todo: generate list of keys for --tts

parser = argparse.ArgumentParser(description="Generate WAV files from text via TTS engines.")
parser.add_argument("infile", type=str, nargs="?", help="Input text file")
parser.add_argument("-o", "--outfile", help="Output WAV path")
parser.add_argument("--tts", default="reverb", choices=["kokoro", "qwen3", "piper", "reverb"], help="TTS backend")
parser.add_argument("--voice", default=None, help="Voice model/preset (or saved .npz/.json voice path for reverb)")
parser.add_argument("--language", default=None, help="Language code for TTS backends that support it (e.g. en, de, fr, es, it, pl, pt)")
parser.add_argument("--variant", default="int8", help="Model weight variant (e.g. fp32, fp16, int8, int4 for reverb)")
parser.add_argument("--ref-audio", default=None, help="Reference audio path for zero-shot voice cloning (reverb)")
parser.add_argument("--ref-text", default=None, help="Exact transcript of --ref-audio for zero-shot voice cloning (reverb)")
parser.add_argument("--rate", type=float, default=24000, help="Sampling rate in Hz")
parser.add_argument("--speed", type=float, default=1, help="Speed multiplier number")
parser.add_argument("--chunker", default="chonkie", help="Use this chunker instead of the builtin")
parser.add_argument("--math", action="store_true", help="math needs to be read in smaller chunks")
parser.add_argument("--intent-server", action="store_true", help="matchbox202x intent server")

conf = parser.parse_args()

if not conf.intent_server:
    missing = []
    if not conf.infile:
        missing.append("infile")
    if not conf.outfile:
        missing.append("-o/--outfile")
    if missing:
        parser.error(f"the following arguments are required unless --intent-server is set: {', '.join(missing)}")