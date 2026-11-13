const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const zlib = require('node:zlib');

const root = path.join(__dirname, '..');
const files = ['whale-character.png', 'whale-blink.png', 'whale-tired.png', 'whale-wave.png', 'whale-celebrate.png', 'whale-working.png', 'whale-sprint.png', 'whale-fight.png'];
const skinFrames = ['character.png', 'blink.png', 'tired.png', 'wave.png', 'celebrate.png', 'working.png', 'sprint.png', 'fight.png'];

function decodeFirstPngRow(image) {
  const chunks = [];
  let offset = 8;
  while (offset < image.length) {
    const length = image.readUInt32BE(offset);
    const type = image.toString('ascii', offset + 4, offset + 8);
    if (type === 'IDAT') chunks.push(image.subarray(offset + 8, offset + 8 + length));
    offset += length + 12;
    if (type === 'IEND') break;
  }
  const scanlines = zlib.inflateSync(Buffer.concat(chunks));
  const width = image.readUInt32BE(16), bytesPerPixel = 4;
  const filter = scanlines[0], row = Buffer.alloc(width * bytesPerPixel);
  assert.ok(filter <= 4, 'supported PNG row filter');
  for (let i = 0; i < row.length; i++) {
    const raw = scanlines[i + 1], left = i >= bytesPerPixel ? row[i - bytesPerPixel] : 0;
    const predictor = filter === 1 || filter === 4 ? left : filter === 3 ? Math.floor(left / 2) : 0;
    row[i] = (raw + predictor) & 255;
  }
  return row;
}

test('all pet frames are matching transparent PNG images', () => {
  for (const file of files) {
    const image = fs.readFileSync(path.join(root, 'assets', file));
    assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', file);
    assert.equal(image.readUInt32BE(16), 600, file + ' width');
    assert.equal(image.readUInt32BE(20), 800, file + ' height');
    assert.equal(image[24], 8, file + ' bit depth');
    assert.equal(image[25], 6, file + ' must have an alpha channel');
  }
});

test('original built-in skin frames have matching dimensions, transparent corners and complete distinct poses', () => {
  for (const skin of ['warm-assistant', 'armored-whale']) {
    const hashes = new Set();
    for (const pose of skinFrames) {
      const file = path.join(root, 'assets', 'skins', skin, pose);
      const image = fs.readFileSync(file);
      assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', skin + '/' + pose + ' PNG signature');
      assert.equal(image.readUInt32BE(16), 600, skin + '/' + pose + ' width');
      assert.equal(image.readUInt32BE(20), 800, skin + '/' + pose + ' height');
      assert.equal(image[24], 8, skin + '/' + pose + ' bit depth');
      assert.equal(image[25], 6, skin + '/' + pose + ' RGBA color type');
      const firstRow = decodeFirstPngRow(image);
      assert.equal(firstRow[3], 0, skin + '/' + pose + ' top-left alpha');
      assert.equal(firstRow[599 * 4 + 3], 0, skin + '/' + pose + ' top-right alpha');
      hashes.add(crypto.createHash('sha256').update(image).digest('hex'));
    }
    assert.equal(hashes.size, skinFrames.length, skin + ' must provide distinct artwork for every pose');
  }
});


test('mini card labels the estimated amount as today’s earnings', () => {
  const pet = fs.readFileSync(path.join(root, 'DesktopPet.cs'), 'utf8');
  assert.ok(pet.includes('graphics.DrawString("今日赚到", labelFont'), 'mini card amount label');
});

test('the desktop pet is launched without overriding the execution policy', () => {
  const hta = fs.readFileSync(path.join(root, '上班鼓励器.hta'), 'utf8');
  assert.match(hta, /DesktopPet\.cs/);
  assert.match(hta, /WorkBankPet\]::Run/);
  assert.match(hta, /-Sta -WindowStyle Hidden -Command/);
  assert.doesNotMatch(hta, /ExecutionPolicy\s+Bypass/i);
  for (const name of ['title', 'petAlivePath', 'petStatePath', 'petBeatPath', 'petReadyPath', 'petControlPath', 'petNoticeDirectory', 'petEventsPath']) {
    assert.match(hta, new RegExp('psQuote\\(' + name + '\\)'), name + ' is quoted');
  }
});
