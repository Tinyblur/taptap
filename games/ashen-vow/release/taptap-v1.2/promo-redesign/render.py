"""Render both native-resolution posters and their small review copies."""
import base64, io, pathlib, re, subprocess
from PIL import Image
root = pathlib.Path(__file__).resolve().parent
chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
for layout, dims in [('wide', (1920, 1080)), ('square', (1440, 1440))]:
    uri = (root / 'duel.html').as_uri() + '?' + layout
    dom = subprocess.check_output([chrome, '--headless', '--disable-gpu', '--allow-file-access-from-files', '--dump-dom', uri], stderr=subprocess.DEVNULL)
    png = re.search(rb'<body>data:image/png;base64,([A-Za-z0-9+/=]+)', dom)
    assert png, 'No poster was rendered'
    im = Image.open(io.BytesIO(base64.b64decode(png[1]))).convert('RGB')
    assert im.size == dims
    stem = f'duel-{dims[0]}x{dims[1]}'
    im.save(root / (stem + '.png'), optimize=True)
    im.thumbnail((480,480)); im.save(root / (stem + '-preview.png'))
