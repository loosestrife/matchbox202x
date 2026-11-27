import os
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

# Add cool-tts, make_wavs, and x11-promises to module path
cool_tts_dir = str(Path(__file__).resolve().parent.parent)
make_wavs_dir = str(Path(__file__).resolve().parent.parent / "make_wavs")
x11_promises_dir = str(Path(__file__).resolve().parent.parent.parent / "x11-promises")

if cool_tts_dir not in sys.path:
    sys.path.insert(0, cool_tts_dir)
if x11_promises_dir not in sys.path:
    sys.path.append(x11_promises_dir)
if make_wavs_dir not in sys.path:
    sys.path.append(make_wavs_dir)

from logger import Logger

try:
    import numpy as np
    HAS_NUMPY = True
except ImportError:
    HAS_NUMPY = False


class TestCoolTTSLogger(unittest.TestCase):

    def test_logger_levels(self):
        log = Logger(module="test")
        log.info("info test")
        log.error("error test")
        log.warn("warn test")
        log.warning("warning test")
        log.debug("debug test")
        log.trace("trace test")

    def test_logger_exception_formatting(self):
        log = Logger(module="test")
        try:
            raise ValueError("Test error formatting")
        except Exception as e:
            log.error(f"Captured expected exception: {e}", exc_info=True)


def _make_fake_reverb_module(sample_rate=24000, voice_lang="en"):
    fake_mod = types.ModuleType("reverb_tts")

    fake_voice = MagicMock()
    fake_voice.language = voice_lang

    fake_model = MagicMock()
    fake_model.sample_rate = sample_rate
    fake_model.preset_voice.return_value = fake_voice
    fake_model.voice.return_value = fake_voice
    fake_model.generate.return_value = np.array([0.0, 0.5, -0.5, 1.0], dtype=np.float32)

    fake_tts_cls = MagicMock()
    fake_tts_cls.from_pretrained.return_value = fake_model

    fake_voice_cls = MagicMock()
    fake_voice_cls.load.return_value = fake_voice

    fake_mod.TTS = fake_tts_cls
    fake_mod.Voice = fake_voice_cls
    return fake_mod, fake_tts_cls, fake_model, fake_voice_cls, fake_voice


@unittest.skipUnless(HAS_NUMPY, "numpy not installed")
class TestReverbTTS(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        with patch.object(sys, "argv", ["make_wavs", "--intent-server"]):
            from make_wavs.conf import conf
            from make_wavs.tts import TTS_REGISTRY
            from make_wavs.tts.tts_reverb import DEFAULT_MODEL, DEFAULT_VOICE, ReverbTTS
        cls.conf = conf
        cls.TTS_REGISTRY = TTS_REGISTRY
        cls.ReverbTTS = ReverbTTS
        cls.DEFAULT_MODEL = DEFAULT_MODEL
        cls.DEFAULT_VOICE = DEFAULT_VOICE

    def test_registry_contains_reverb(self):
        self.assertEqual(self.conf.tts, "reverb")
        self.assertIn("reverb", self.TTS_REGISTRY)
        self.assertIs(self.TTS_REGISTRY["reverb"], self.ReverbTTS)

    def test_preset_voice_and_generate_samples(self):
        ReverbTTS = self.ReverbTTS
        DEFAULT_MODEL = self.DEFAULT_MODEL
        DEFAULT_VOICE = self.DEFAULT_VOICE

        fake_mod, fake_tts_cls, fake_model, _, fake_voice = _make_fake_reverb_module(
            sample_rate=24000, voice_lang="pl"
        )
        with patch.dict(sys.modules, {"reverb_tts": fake_mod}):
            engine = ReverbTTS(variant="int8", voice="pl_male_standard", speed=1.2, ref_audio=None, ref_text=None)
            samples, rate = engine.generate_samples("Cześć świecie")

        fake_tts_cls.from_pretrained.assert_called_once_with(DEFAULT_MODEL, variant="int8", device=None)
        fake_model.preset_voice.assert_called_once_with("pl_male_standard")
        fake_model.generate.assert_called_once_with("Cześć świecie", fake_voice, "pl", speed=1.2)
        self.assertEqual(rate, 24000)
        self.assertEqual(samples.dtype, np.int16)
        self.assertEqual(len(samples), 4)
        self.assertEqual(int(np.max(np.abs(samples))), int(32767 * 0.95))

        # Default voice when voice=None
        fake_model.preset_voice.reset_mock()
        with patch.dict(sys.modules, {"reverb_tts": fake_mod}), \
             patch("make_wavs.tts.tts_reverb._get_conf", return_value=None):
            ReverbTTS()
        fake_model.preset_voice.assert_called_once_with(DEFAULT_VOICE)

    def test_voice_cloning_and_saved_voice_file(self):
        from make_wavs.tts.tts_reverb import ReverbTTS

        fake_mod, _, fake_model, fake_voice_cls, fake_voice = _make_fake_reverb_module()
        with patch.dict(sys.modules, {"reverb_tts": fake_mod}):
            engine = ReverbTTS(
                variant="fp16",
                voice="",
                language="en",
                speed=1.0,
                ref_audio="ref.wav",
                ref_text="Hello world.",
            )
            samples, rate = engine.generate_samples(["Hello", "again"])

        fake_model.voice.assert_called_once_with("ref.wav", "Hello world.", language="en")
        fake_model.generate.assert_called_once_with("Hello again", fake_voice, "en", speed=1.0)
        self.assertEqual(rate, 24000)
        self.assertEqual(samples.dtype, np.int16)

        with tempfile.NamedTemporaryFile(suffix=".json") as tmp:
            with patch.dict(sys.modules, {"reverb_tts": fake_mod}):
                ReverbTTS(variant="int8", voice=tmp.name, language="en", speed=1.0, ref_audio=None, ref_text=None)
            fake_voice_cls.load.assert_called_once_with(tmp.name)

    def test_empty_text_and_partial_ref_args(self):
        from make_wavs.tts.tts_reverb import ReverbTTS

        fake_mod, _, fake_model, _, _ = _make_fake_reverb_module()
        with patch.dict(sys.modules, {"reverb_tts": fake_mod}):
            engine = ReverbTTS(variant="int8", voice="en_female_narrator", language="en", speed=1.0, ref_audio=None, ref_text=None)
            samples, rate = engine.generate_samples("   ")
            self.assertEqual(rate, 24000)
            self.assertEqual(samples.size, 0)
            self.assertEqual(samples.dtype, np.int16)
            fake_model.generate.assert_not_called()

            with self.assertRaises(ValueError):
                ReverbTTS(variant="int8", voice="", language="en", speed=1.0, ref_audio="ref.wav", ref_text=None)

    def test_configure_rocm_env_for_gfx1035(self):
        from make_wavs.tts.tts_reverb import _configure_rocm_env

        with tempfile.TemporaryDirectory() as tmpdir:
            node0 = Path(tmpdir) / "0"
            node1 = Path(tmpdir) / "1"
            node0.mkdir()
            node1.mkdir()
            (node0 / "properties").write_text("gfx_target_version 0\n", encoding="utf-8")
            (node1 / "properties").write_text("gfx_target_version 100305\n", encoding="utf-8")

            with patch.dict(os.environ, {}, clear=False):
                os.environ.pop("HSA_OVERRIDE_GFX_VERSION", None)
                _configure_rocm_env(Path(tmpdir))
                self.assertEqual(os.environ.get("HSA_OVERRIDE_GFX_VERSION"), "10.3.0")

            with patch.dict(os.environ, {"HSA_OVERRIDE_GFX_VERSION": "11.0.0"}, clear=False):
                _configure_rocm_env(Path(tmpdir))
                self.assertEqual(os.environ.get("HSA_OVERRIDE_GFX_VERSION"), "11.0.0")


if __name__ == "__main__":
    unittest.main()
