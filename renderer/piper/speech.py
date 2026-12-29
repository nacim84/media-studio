"""Private, single-request Piper endpoint for OpenTV's compatible speech client."""
import io
import json
import logging
import signal
import wave
from http.server import BaseHTTPRequestHandler, HTTPServer

MODEL = 'local:piper'
CATALOG = json.dumps({'data': [{
    'id': MODEL, 'modality': 'audio', 'protocol': 'openai-speech',
    'supported_modes': ['text-to-speech'],
}]}).encode()


def speech_text(body):
    req = json.loads(body.decode('utf-8'))
    if not isinstance(req, dict) or req.keys() - {'input', 'model', 'voice', 'response_format'}:
        raise ValueError('Invalid request')
    if req.get('model') != MODEL or req.get('voice') != 'siwis' or req.get('response_format') != 'wav':
        raise ValueError('Invalid speech settings')
    text = req.get('input')
    if not isinstance(text, str) or not text.strip() or len(text) > 320 or '\x00' in text or '[[' in text:
        raise ValueError('Expected plain text')
    text.encode('utf-8')  # Reject unpaired surrogates before passing text to eSpeak.
    return text


class SpeechHandler(BaseHTTPRequestHandler):
    timeout = 5

    def log_message(self, *args):
        # Never log request content or URLs.
        pass

    def reply(self, mime, body):
        self.send_response(200)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path != '/v1/models':
            return self.send_error(404)
        self.reply('application/json', CATALOG)

    def do_POST(self):
        if self.path != '/v1/audio/speech':
            return self.send_error(404)
        if self.headers.get_content_type() != 'application/json' or 'Transfer-Encoding' in self.headers:
            return self.send_error(415)
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 4096:
                return self.send_error(413)
            text = speech_text(self.rfile.read(length))
        except (ValueError, RecursionError):
            return self.send_error(400)

        audio = io.BytesIO()
        # If native inference hangs, let Docker restart only this process.
        signal.alarm(90)
        try:
            with wave.open(audio, 'wb') as out:
                self.server.voice.synthesize_wav(text, out)
                if not out.getnframes():
                    return self.send_error(422)
        except Exception:
            logging.error('Piper synthesis failed')
            return self.send_error(500)
        finally:
            signal.alarm(0)
        self.reply('audio/wav', audio.getvalue())


if __name__ == '__main__':
    from piper_tts import PiperVoice

    logging.disable(logging.WARNING)
    with HTTPServer(('0.0.0.0', 8000), SpeechHandler) as server:
        server.voice = PiperVoice.load('siwis.onnx')
        server.serve_forever()
