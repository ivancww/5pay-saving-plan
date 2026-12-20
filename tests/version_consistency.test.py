from pathlib import Path

build = Path('src/build.js').read_text()
service_worker = Path('sw.js').read_text()
workflow = Path('.github/workflows/deploy-pages.yml').read_text()
metadata = Path('version.json').read_text()

assert "export const APP_VERSION = 'V1.17.11';" in build
assert "__AVA_DEPLOYMENT_ID__" in build
assert '"version": "V1.17.11"' in metadata
assert '"buildId": "__AVA_DEPLOYMENT_ID__"' in metadata
assert "__AVA_DEPLOYMENT_ID__" in service_worker
assert 'sed -i "s/__AVA_DEPLOYMENT_ID__/${GITHUB_SHA}/g" sw.js src/build.js version.json' in workflow
print('Saving app version and deployment identity contracts passed')

# Lifestyle assets must retain the 2:1 display dimensions.
for name in ('enjoy', 'work', 'family', 'future'):
    image = Path(f'assets/lifestyle-{name}.webp').read_bytes()
    assert image[:4] == b'RIFF' and image[8:16] == b'WEBPVP8 '
    assert image[23:26] == bytes.fromhex('9d012a')
    width = int.from_bytes(image[26:28], 'little') & 0x3fff
    height = int.from_bytes(image[28:30], 'little') & 0x3fff
    assert (width, height) == (1600, 800), (name, width, height)
