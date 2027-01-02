import { strict as assert } from 'node:assert';
import { strToU8 } from 'fflate';
import sharp from 'sharp';

// Ultra 4850X, OS 16.0.4. Reversing the ZIP entries did not change the
// selected spelling, directory order or loadStatus of any of these paths.
export async function checkPackageAssets(sceneCheck) {
  const art = (width, background) =>
    sharp({ create: { width, height: 20, channels: 3, background } })
      .png()
      .toBuffer();
  const entries = [
    ['Data/Header.xml', strToU8('title')],
    ['Data/HEADER.xml', strToU8('caps')],
    ['Images/16X9/Mark.png', await art(20, '#ff0000')],
    ['Images/16X9/MARK.png', await art(30, '#00ff00')],
  ];
  const names = ['Images/16X9/Mark.png', 'Images/16X9/MARK.png', 'images/16x9/mark.PNG', 'Images/missing.png'];
  for (const reverse of [false, true]) {
    await sceneCheck(
      'asset-order-' + reverse,
      names
        .map(
          (name, i) => `<Poster id="art${i}" translation="[${i * 40},0]" width="40" height="40" uri="pkg:/${name}"/>`
        )
        .join(''),
      `sub init()
        m.top.setFocus(true)
        m.top.backgroundURI = ""
        m.top.backgroundColor = "0x000000ff"
        fs = CreateObject("roFileSystem")
        if ReadAsciiFile("pkg:/Data/Header.xml") <> "title" then throw "exact title"
        if ReadAsciiFile("pkg:/Data/HEADER.xml") <> "caps" then throw "exact caps"
        if ReadAsciiFile("pkg:/data/HeaDer.XML") <> "caps" then throw "case fallback"
        if ReadAsciiFile("pkg:/DATA/missing.xml") <> "" then throw "missing file"
        if not fs.exists("pkg:/DATA/heADER.xml") or fs.stat("pkg:/data/header.XML").size <> 4 then throw "file"
        if not fs.exists("pkg:/DATA/inner") or fs.stat("pkg:/data/").type <> "directory" then throw "directory"
        if fs.getDirectoryListing("pkg:/data").join("|") <> "HEADER.xml|Header.xml|inner" then throw "children"
        if fs.findRecurse("pkg:/DATA/", "Field").join("|") <> "inner/Field.xml" then throw "recursive"
        if ReadAsciiFile("pkg:/Data/../Escape") <> "" or fs.exists("pkg:/Data/%2e%2e/Escape") then throw "traversal"
        if fs.exists("pkg:/pkg:/Data/") then throw "nested scheme"
        if ReadAsciiFile("pkg:/Data/./Header.xml") <> "title" then throw "dot segment"
        if ReadAsciiFile("pkg:/https://example.invalid/Exact") <> "" then throw "mapped URL in package"
        transfer = CreateObject("roUrlTransfer")
        transfer.setUrl("https://example.invalid/Exact")
        if transfer.getToString() <> "offline" then throw "mapped URL"
        transfer.setUrl("https://example.invalid/exact")
        if transfer.getToString() <> "" or transfer.getResponseCode() <> 404 then throw "folded URL"
        transfer.setUrl("https://example.invalid/a/../Exact")
        if transfer.getToString() <> "" then throw "mapped traversal"
        sizes = [20, 30, 30]
        for i = 0 to 3
          image = CreateObject("roBitmap", m.top.findNode("art" + i.toStr()).uri)
          if i = 3
            if image <> invalid then throw "missing bitmap"
          else if image.getWidth() <> sizes[i]
            throw "bitmap spelling"
          end if
        next
      end sub
      function onKeyEvent(key, press)
        if not press then return false
        for i = 0 to 3
          poster = m.top.findNode("art" + i.toStr())
          print "poster " + poster.uri + " " + poster.loadStatus
        next
        return true
      end function`,
      async (page, logs) => {
        await page.waitForLoadState('networkidle');
        await page.keyboard.press('Enter');
        assert.deepEqual(
          logs.filter(line => line.startsWith('poster ')),
          names.map((name, i) => 'poster pkg:/' + name + (i === 3 ? ' failed' : ' ready'))
        );
        const png = await page.screenshot({ clip: { x: 0, y: 20, width: 160, height: 1 } });
        const pixels = await sharp(png).removeAlpha().raw().toBuffer();
        const center = i => [...pixels.subarray(60 + 120 * i, 63 + 120 * i)];
        assert.deepEqual([0, 1, 2, 3].map(center), [
          [255, 0, 0],
          [0, 255, 0],
          [0, 255, 0],
          [0, 0, 0],
        ]);
      },
      {
        files: {
          ...Object.fromEntries(reverse ? [...entries].reverse() : entries),
          'Data/inner/Field.xml': strToU8('nested'),
          'Database/Other.xml': strToU8('sibling'),
          'Data/../Escape': strToU8('unsafe'),
          'Data/%2e%2e/Escape': strToU8('unsafe'),
        },
        resources: {
          'https/example.invalid/Exact': strToU8('offline'),
          'https/example.invalid/a/../Exact': strToU8('unsafe'),
        },
      }
    );
  }

  // Rebuilding a content row can dispose a Poster in the same turn it
  // receives a URI. The browser still needs to start that image request.
  await sceneCheck(
    'package-poster-rebuild',
    '<ZoomRowList id="rows" itemComponentName="ImageTile"/>',
    `sub init()
      m.top.setFocus(true)
    end sub
    function onKeyEvent(key, press)
      if not press then return false
      if key = "back" then return false
      rows = m.top.findNode("rows")
      data = CreateObject("roSGNode", "ContentNode")
      rows.content = data
      for i = 1 to 4
        row = CreateObject("roSGNode", "ContentNode")
        row.createChild("ContentNode").hdPosterUrl = "pkg:/images/tile.png"
        data.appendChild(row)
      next
      return true
    end function`,
    async page => {
      await page.locator('#rows').waitFor({ state: 'attached' });
      await page.evaluate(() => {
        const create = URL.createObjectURL;
        const revoke = URL.revokeObjectURL;
        window.liveImages = new Set();
        URL.createObjectURL = data => {
          const url = create(data);
          window.liveImages.add(url);
          return url;
        };
        URL.revokeObjectURL = url => {
          window.liveImages.delete(url);
          revoke(url);
        };
      });
      for (const key of ['ArrowRight', 'ArrowLeft']) {
        await page.keyboard.press(key);
        await page.waitForFunction(() => {
          const tiles = document.querySelectorAll('#tile');
          return tiles.length > 1 && [...tiles].every(tile => tile.style.backgroundImage.includes('blob:'));
        });
        assert.equal(await page.evaluate(() => window.liveImages.size), await page.locator('#tile').count());
      }
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => window.liveImages.size === 0);
    },
    {
      files: {
        'Images/Tile.png': await art(30, '#00ff00'),
        'components/ImageTile.xml': strToU8(`<component name="ImageTile" extends="Group">
          <interface><field id="itemContent" type="node" onChange="update"/></interface>
          <script><![CDATA[sub update()
            m.top.findNode("tile").uri = m.top.itemContent.hdPosterUrl
          end sub]]></script>
          <children><Poster id="tile" width="50" height="50"/></children>
        </component>`),
      },
    }
  );
}
