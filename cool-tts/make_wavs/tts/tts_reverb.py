import os
from pathlib import Path
import numpy as np
from ..logger import Logger

DEFAULT_MODEL = "software-mansion/Reverb-TTS"
DEFAULT_VOICE = "en_female_narrator"
DEFAULT_VARIANT = "int8"
KFD_NODES_DIR = Path("/sys/class/kfd/kfd/topology/nodes")

logger = Logger(module="tts_reverb")


def _configure_rocm_env(nodes_dir: Path = KFD_NODES_DIR) -> None:
    """
    Sets HSA_OVERRIDE_GFX_VERSION=10.3.0 before importing torch on RDNA2 GPUs/APUs
    (e.g. gfx1035 / Radeon 680M, gfx_target_version 100305) that ROCm PyTorch wheels
    do not ship native kernels for, preventing a SIGSEGV on the first GPU op.
    """
    if "HSA_OVERRIDE_GFX_VERSION" in os.environ or not nodes_dir.is_dir():
        return
    try:
        for props in sorted(nodes_dir.glob("*/properties")):
            for line in props.read_text(encoding="utf-8", errors="ignore").splitlines():
                if line.startswith("gfx_target_version "):
                    ver = int(line.split()[1])
                    if 100301 <= ver <= 100309:
                        os.environ["HSA_OVERRIDE_GFX_VERSION"] = "10.3.0"
                        logger.info(
                            f"Detected ROCm gfx_target_version={ver}; "
                            "setting HSA_OVERRIDE_GFX_VERSION=10.3.0"
                        )
                        return
    except OSError:
        pass


def normalize(samples: np.ndarray) -> np.ndarray:
    if samples.size == 0:
        return samples.astype(np.int16)
    max_val = np.max(np.abs(samples))
    if max_val > 0:
        return (samples / max_val * 32767 * 0.95).astype(np.int16)
    return samples.astype(np.int16)


def _get_conf():
    try:
        from ..conf import conf
        return conf
    except Exception:
        return None


class ReverbTTS:
    def __init__(
        self,
        model_name: str | Path = DEFAULT_MODEL,
        variant: str | None = None,
        voice: str | Path | None = None,
        language: str | None = None,
        speed: float | None = None,
        ref_audio: str | Path | None = None,
        ref_text: str | None = None,
        device: str | None = None,
    ):
        _configure_rocm_env()
        try:
            from reverb_tts import TTS, Voice
        except ImportError as exc:
            raise ImportError(
                "reverb-tts is not installed. Install it with `uv sync` "
                "or `pip install reverb-tts`."
            ) from exc

        conf = _get_conf() if any(
            v is None for v in (variant, voice, language, speed, ref_audio, ref_text)
        ) else None

        if variant is None:
            variant = getattr(conf, "variant", None) or DEFAULT_VARIANT
        if voice is None:
            voice = getattr(conf, "voice", None)
        if language is None:
            language = getattr(conf, "language", None)
        if speed is None:
            speed = getattr(conf, "speed", None)
            if speed is None:
                speed = 1.0
        if ref_audio is None:
            ref_audio = getattr(conf, "ref_audio", None)
        if ref_text is None:
            ref_text = getattr(conf, "ref_text", None)

        if (ref_audio is None) != (ref_text is None):
            raise ValueError("Both ref_audio and ref_text must be provided together for voice cloning.")

        logger.info(f"Loading Reverb-TTS model {model_name} (variant={variant})...")
        self.model = TTS.from_pretrained(model_name, variant=variant, device=device)

        if ref_audio is not None and ref_text is not None:
            clone_lang = language or "en"
            logger.info(f"Encoding reference voice from {ref_audio} (language={clone_lang})")
            self.voice = self.model.voice(ref_audio, ref_text, language=clone_lang)
        elif voice is not None and Path(voice).is_file():
            logger.info(f"Loading saved voice from {voice}")
            self.voice = Voice.load(voice)
        else:
            preset_name = str(voice) if voice else DEFAULT_VOICE
            logger.info(f"Loading Reverb-TTS preset voice '{preset_name}'")
            self.voice = self.model.preset_voice(preset_name)

        self.language = language or self.voice.language
        self.speed = float(speed)
        self.sample_rate = self.model.sample_rate

    def generate_samples(self, text: str | list[str]):
        """
        Generates full audio array for the given text at once.
        Matches PiperTTS / KokoroTTS generate_samples interface.
        """
        if isinstance(text, list):
            text = " ".join(text)

        text = text.strip()
        if not text:
            return np.array([], dtype=np.int16), self.sample_rate

        logger.info("got text:", text)
        samples = self.model.generate(
            text,
            self.voice,
            self.language,
            speed=self.speed,
        )
        return normalize(np.asarray(samples)), self.sample_rate
