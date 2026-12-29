import json
import unittest

from speech import speech_text


class SpeechTest(unittest.TestCase):
    def test_only_plain_text_for_the_fixed_voice(self):
        request = {'model': 'local:piper', 'voice': 'siwis', 'response_format': 'wav', 'input': 'É' * 320}
        self.assertEqual(speech_text(json.dumps(request).encode()), request['input'])
        for change in ({'model': 'tts-1'}, {'voice': 'unknown'}, {'response_format': 'mp3'},
                       {'input': ' '}, {'input': 'x' * 321}, {'input': '[[a]]'}, {'input': '\0'},
                       {'input': 42}, {'file': '/tmp/output.wav'}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                speech_text(json.dumps({**request, **change}).encode())
