# OC Base Mesh Workshop v2

[中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

A base mesh generator for multi-limbed characters. Write one sentence describing the body ("two heads, two pairs of arms, two pairs of breasts", "Asura", "nine tails, six wings") and you get a base mesh you can import into Blender: a single closed mesh you can start sculpting right away, with a skeleton and weights if you want them. Once the body is set, you can also drag the joints right here to pose it.

![Multi-headed, multi-armed forms in the three body styles](docs/body-forms.png)

- **Three body styles**: Mannequin, Anime body, and Ready-made (sixteen ready-made VRoid characters, ten girls and six boys; with several upper bodies each one can be a different character; you can also load your own VRM).
- **Parts**: 1–3 upper bodies, 1–5 heads, 0–4 pairs of arms, 0–20 breasts (1–4 per row), 1–12 legs, plus tails, wings, horns and animal ears; lower bodies such as centaur, arachne (spider body) and humantaur.
- **Adjusting**: body-shape sliders; move, rotate and scale any single part; undo / redo.
- **Posing**: drag the joints to pose; 60 ready-made poses and 16 hand gestures; Ready-made characters also get expressions and gaze.
- **Export**: GLB (optionally with bones and weights), VRM, OBJ, STL, and screenshots with a transparent background.
- **Where to use it**: in a desktop browser, packaged as an exe, as an Android installer, or put online and opened on a phone.

The instructions are written for Blender beginners on Windows, with a menu path or key for every step.

- [Install and run](#install-and-run)
- [Interface](#interface)
- [Shape](#shape)
- [Three body styles](#three-body-styles)
- [Manual tweaks](#manual-tweaks)
- [Pose](#pose)
- [Several characters (scene)](#several-characters-scene)
- [Export](#export)
- [Import into Blender](#import-into-blender)
- [Using it with Tripo](#using-it-with-tripo)
- [FAQ](#faq)
- [Known limitations](#known-limitations)
- [Assets and attribution](#assets-and-attribution)
- [Development](#development)

## Install and run

1. Install [Node.js](https://nodejs.org/): on the download page pick the LTS version (20 or later) and click "Next" through the installer.
2. Open a terminal in this folder: in File Explorer go into the folder, type `pwsh` in the address bar and press Enter.
3. Install the dependencies before the first run (only once; needs an internet connection):

   ```powershell
   npm install
   ```

4. Start it:

   ```powershell
   npm run dev
   ```

   Your browser opens http://localhost:5173 automatically. When you're done, go back to the terminal and press `Ctrl + C` to stop.

After that you only need steps 2 and 4 each time.

### Without Node.js

| You want | Command | You get |
| --- | --- | --- |
| An exe to send to others | `npm run pack` | In `release`: `OC白模工坊.exe` (about 13 MB; double-click to use, no installation, no internet needed), the user guides (`使用说明.txt` in Chinese, `Guide-en.txt` in English, `ガイド-ja.txt` in Japanese), and a zip that bundles them together |
| An Android installer | `npm run apk` | `OC白模工坊.apk` in `release` (about 17 MB, Android 10 or later) |
| Put it online and open it on a phone | `npm run build` | The `dist` folder is a purely static website; upload it to a host such as GitHub Pages, Cloudflare Pages or Netlify and it works, on iPhones too |

- The exe is not digitally signed, so the first double-click may show "Windows protected your PC": click "More info", then "Run anyway". The other person needs Windows 10 / 11 and one of Edge, Chrome or Firefox.
- To install the Android package you need to allow installing apps from unknown sources. It requests no permissions; exported files are saved in the "OC白模工坊" folder inside the phone's Downloads folder.
- Building the Android package needs a JDK (environment variable `JAVA_HOME`) and the `build-tools` and `platforms` from the Android SDK (environment variable `ANDROID_HOME`); you don't need Android Studio. The signing key `tools/android/sign.keystore` is generated the first time you build. Don't lose it: without it, a new package can't be installed over an old one.
- Just trying it at home: put the phone and the computer on the same Wi-Fi, run `npx vite preview --host` on the computer, and open the `http://192.168.….…:4173/` address it prints in the phone's browser.
- Repackage after you change the workshop.

**Checking for updates**: the exe and the Android package can update themselves from inside the workshop. "Check for updates" is in the "⋯" menu at the top right, and when the workshop is opened it also checks by itself if it hasn't checked in the last 10 minutes. When a new version is available a card pops up: "Update now" downloads only the files that changed, and once it's done, "Reload" switches to the new version with all your settings kept; when the installer itself (exe, apk) has a new version, it can be updated from inside the workshop as well. If a new version fails to start, it falls back to the previous one by itself. On older Android phones with a WebView below 86, 2.7.3 doesn't receive automatic updates; install the new version by hand once.

## Interface

![How it looks on a phone in portrait](docs/mobile.png)

- **The toolbar along the top**: on the left, the "Shape / Pose" switch chooses what you are doing, next to Undo / Redo; on the right are the readouts for height, heads tall and triangle count (orange text after them is a warning), the "Export" button, and the "⋯" menu (language, theme and color scheme, tour, source code link).
- **The left side is the 3D view**. Left-drag to rotate, scroll to zoom, right-drag to pan, click a part to select it. At the bottom left are the view buttons (Front / Side / Back / 3/4) and "Bones" to show the skeleton.
- **The right side is the settings panel**, with a column of icons on its left: Start (Body style, Body description, Presets), Parts, Form, Look (Body shape, Hair) and Tweak (Manual tweaks, Mesh); in Pose mode these become Pose, Hands, Face and Pose library. Below them are Scene and View (Camera & lighting, Reference images), which both modes share. Click one and the panel shows that group; selecting a part switches to "Tweak", and deselecting goes back. The longer notes in each section stay hidden until you click "Notes" at the top right of the panel. Saving and loading a config file is in the "…" menu at the top right. Drag the left edge of the panel to change its width (remembered in the browser); double-click the edge to reset it.
- **Language**: the interface is available in Chinese, English and Japanese. Use the language drop-down at the top of the "⋯" menu (top right); the theme (System / Light / Dark) and the color scheme are in the same menu. The first time you open it, it follows the browser's language; adding `?lang=en` (or `zh`, `ja`) to the address also works.
- **Tour**: it appears automatically the first time you open the workshop. It starts by asking for a language, then walks you through a few areas; in the steps on the 3D view, adjusting individual limbs, and posing, you can try things out on the model right away. It can be skipped; to see it again, click "Tour" under the title.
- **What's new**: each time you open the workshop it shows what changed in the latest version (earlier versions are folded below; the notes are in Chinese only). Tick "Don't show again" to stop it for this version; it comes back after the next update. "What's new" in the "…" menu at the top right opens it at any time.
- **Phone in portrait**: the 3D view fills the screen. Drag with one finger to rotate; pinch with two fingers to zoom and drag with two fingers to pan.
  - In Shape mode the settings sit in a drawer at the bottom, one section at a time; tap a section name along the top of the drawer to switch (swipe sideways for more). The drawer is as tall as that section needs, so short sections leave more room for the model. Drag the handle (or tap it) to change the height; drag it all the way down to see the model full-screen. Tapping a part moves the camera in and switches the drawer to "Tweak"; tap ✕ to deselect and the camera flies back.
  - In Pose mode there is a row of icons at the bottom (Pose, Hands, Face, Library, Scene, Camera, Refs). Tap one to pop up that section and tap the model to close it; tapping a joint pops up a small card.
  - Two round buttons on the right: views (Front / Side / Back / 3/4, Bones) and export. At the top right are undo, redo, reset and "…" (language, theme, tour, save and load config, source link). The longer notes stay hidden until you tap "? Notes" at the top right of the drawer.

## Shape

### Writing a description

Type the body description into the "Body description" box; the model updates by itself about 0.3 seconds after you stop typing. In the row of tags below it, the ones that light up are the parts it recognized, and "What it understands" shows how each piece was recognized.

| What to write | Examples |
| --- | --- |
| Part + number + counter | `two heads`, `three pairs of arms`, `nine tails`, `four horns`, `6 eyes`, `three faces`, `two torsos`, `left upper body with 2 heads and 2 pairs of arms` |
| No such part | `no tail`, `no horns`, `flat chest` |
| Idioms and keywords | `Asura`, `kitsune`, `seraph`, `centaur`, `humantaur`, `spider girl`, `cat ears`, `Geryon` |
| English tags | `four_arms` `multiple_tails` `centaur` `humantaur` `three_faces` `1boy` |
| Height and head-to-body ratio | `165 cm`, `1.7 m`; `eight heads tall` |
| Gender and pose | `male`, `boy`, `girl`; `T-pose`, `A-pose` |
| Hairstyle and hair color | `twin tails`, `ponytail`, `long hair`, `bob cut`; `blonde hair`, `silver hair`; `twintails` `blonde_hair` |
| How the legs are arranged | `legs side by side`, `tandem legs`, `gathered legs`, `side by side hips` |

<details>
<summary>The Chinese phrasings from the original examples also work</summary>

- Part + number + counter: 「两个头」 (two heads), 「三对手臂」 (three pairs of arms), 「九条尾巴」 (nine tails), 「每个头四只角」 (four horns per head), 「6 只眼睛」 (6 eyes), 「三张脸」 (three faces), 「两个上半身」 (two upper bodies), 「左边的上半身两个头、两对手臂」 (left upper body: two heads, two pairs of arms)
- No such part: 「没有尾巴」 (no tail), 「无角」 (no horns), 「平胸」 (flat chest)
- Idioms and keywords: 「三头六臂」 and 「三面六臂」 (three heads / faces, six arms), 「九尾」 (nine tails), 「六翼」 (six wings), 「阿修罗」 (Asura), 「半人马」 (centaur), 「人腿人马」 (humantaur), 「蜘蛛女」 (spider girl), 「猫耳」 (cat ears), 「革律翁」 (Geryon)
- Height and head-to-body ratio: 「身高 165」 (height 165), 「八头身」 (eight heads tall)
- Gender and pose: 「男性」 (male), 「少年」 (boy), 「少女」 (girl); 「T-pose」, 「双臂平举」 (arms stretched out sideways), 「A-pose」
- Hairstyle and hair color: 「双马尾」 (twin tails), 「马尾」 (ponytail), 「长直发」 (long straight hair), 「波波头」 (bob cut); 「金发」 (blonde hair), 「银色长发」 (long silver hair), 「黑长直」 (long straight black hair)
- Leg arrangement: 「腿左右并排」 (side by side), 「胯部聚拢」 (gathered at the pelvis), 「横排多胯」 (pelvises side by side), 「前三后三」 (three front, three back)

</details>

### Presets and parts

- **Presets**: 13 ready-made combinations; click one to switch to it (the last one, Chu Yunxuan, is six heads in front-and-back rows; on the Anime body it is assembled from copied blocks, on the Mannequin and Ready-made it uses the "Front-and-back rows" ring layout, and switching body style right after applying it applies it again for the new style; with ready-made poses the backs do not bend and the legs packed together move as one; changing body shape afterwards re-arranges the blocks automatically until you edit a block by hand; on the Anime body the whole upper body is one piece, "Chu Yunxuan torso", which you can select under Manual tweak to move, rotate or scale as a whole, the upper body is a little shorter than the legs, each side has two ribcages and narrows towards the top, both rows of arms rest in a T-pose, and with ready-made poses the arms never cross in front of the faces and chests in the middle).
- **Parts**: the "Parts" section has one card per part (head, arms, breasts, legs, tails, wings). Use − and + on the card header to set how many, and click the header to open that part's own layout, style and size; a closed card shows the current choices in small text. 1–5 heads, 0–4 pairs of arms, 0–20 breasts, 1–12 legs, 0–9 tails, 0–3 pairs of wings, and for each head 0–4 horns, 1–6 eyes and 0–2 pairs of animal ears (horns, eyes and animal ears are inside the Head card); the 1–3 upper bodies are set under "Form". With several upper bodies, heads, arms, breasts and wings are counted per upper body, and an "Edit which upper body" row appears at the top of "Parts". After picking Left or Right (and Middle with three), heads, arms, breasts, horns, eyes and animal ears change only on that upper body (left and right are the character's own). "All" changes every upper body, and also resets the ones that were set separately (a number followed by an asterisk means some upper bodies were set separately).
- After you click a preset or change a count, the description box is rewritten as one canonical sentence so you can keep editing it.

### Layouts and body form

Layouts for multiple heads, multiple pairs of arms and legs live in each part's card under "Parts" and only appear when they apply (two or more heads, two or more pairs of arms, three or more legs). Whether the whole body is Normal, Multi-torso, Conjoined or Ring is a four-way choice under "Form": only the chosen one shows its options, and switching away and back keeps what you had picked.

- **Multiple heads**:
  - "Clustered" (default): in the style of anime multi-headed characters, the body is still one person's and the heads huddle face to face, each with its own neck. With four or five heads, each head is a little smaller.
  - "1 head, N faces": like Asura's "three faces, six arms" in Buddhist statues, there is only one head and one neck, and the extra faces each look to a different side.
  - "Wide torso": only takes effect with the Anime body, two heads, and a "Pelvis row" of two pelvises; the two heads each keep a neck and shoulders, and merge into one torso two people wide.
- **Multiple pairs of arms**: "Stacked along the torso" (each extra row lengthens the torso by one section) or "Gathered at shoulders" (the extra arms grow from behind the shoulders, and from the front they look like layered fans).
- **Legs** are counted individually, so an odd number is fine. With three or more legs there are several arrangements. With "Auto", 4 legs make a centaur, 6 or more make an arachne, and an odd number goes "Side by side":
  - Centaur, arachne: the upper body sits on a horse body or a spider body (these two only come in pairs of legs, so an odd number gets one extra leg).
  - Humantaur: a sideways section of human waist behind the body, followed by another human pelvis and legs.
  - Tandem: the pelvis is stretched out, and several pairs of human legs are packed front to back.
  - Side by side: everything below the waist is widened, and the legs stand in an evenly spaced row.
  - Gather at pelvis: the pelvis stays as wide as one person's, the pelvises sit one against the next, and the legs spread outward more and more toward the bottom.
  - Pelvis row: several complete pelvises stand in a row, two legs each.
  - For Humantaur and Tandem you can choose how many legs each pelvis carries ("three front, three back").
- **Breasts per row** (1–4, shown when there are two or more breasts): breasts are counted one by one and laid out in rows — two per row is ordinary pairs, an odd one sits in the middle, three or four per row are each a little smaller; when the count is not a multiple, the bottom row has fewer. In a description write "six breasts, three per row". Ready-made characters manage at most two per row.
- **Ring of bodies** (Mannequin and Anime body): several people (3–8) stand back to back in a ring, facing outward, fused into one body — the heads form a ring, the breasts go all the way around, and the legs spread out on every side. "Separate pelvises" keeps each person's own waist and pelvis visible; "Fused pelvis" merges them into one round barrel. Heads, breasts and legs (up to 6 each) are counted per person; arms grow only on the left and right sides of the whole body, and the number of arm pairs is the number of arms on each side. "Ring breasts" can be staggered (each ring packed to the size of the breasts, every other ring shifted half a step), staggered and tapering, or in aligned rows; "Middle legs" chooses whether legs also grow under the middle of the ring; "Leg direction" chooses facing outward or all forward; "Ring tightness" is a 50%–130% slider. A third layout, "Front-and-back rows": the people split into a front row and a back row, back to back, with their upper bodies pressed together; the pelvises underneath stand in separate rows, each one a complete pelvis, and all legs face forward. "Pelvis rows" (2–5) and "Pelvises per row" can be set separately, the breasts follow "Breasts per row" on the front and back faces, and tightness goes down to 30%. The backs do not bend in a ring, and ready-made poses are applied to each person. There is no ring for conjoined bodies or ready-made characters.
- **Multiple upper bodies** (1–3): two or three upper bodies branch off the waist of one pelvis, standing side by side and fanning out to both sides, like Geryon in Greek myth (the Anime body stands them upright side by side: with two, their inner sides touch; with three, they are spaced apart and each has its own waist from just above the pelvis). Each upper body gets its own set of heads, arms, breasts and wings as set, and the middle arms reach forward. Heads, arms, breasts, horns, eyes and animal ears can be set for each upper body separately (see "Parts" above); two upper bodies on a "Pelvis row" of two normally merge into one wide torso, but when the two sides have different counts, each upper body stands upright on its own.

  ![Setting heads, arms and breasts per upper body](docs/per-torso.png)
- **Multiple tails** fan out to both sides from the tail root.
- **Hands**: "Separate fingers" (default) is a ready-made hand with each finger separate; "Joined fingers (mitten)" is a single palm plus a thumb, only suitable as a rough starting point. Separate-finger hands (on the Anime body too) can have 3–8 fingers, thumb included, under "Fingers per hand": extra fingers are copies of the ring finger, placed between the ring finger and the little finger; with fewer, the ring finger goes first, then the middle finger. The Anime body's feet can have 2–8 toes under "Toes per foot": extra toes are copies of the second toe; with fewer, the fourth toe goes first, then the third and the second; the heel and ankle don't change, only the forefoot gets wider or narrower.
- **Hand–foot swap**: set "Arm ends in" to "Feet" and each arm ends in a foot (with the arm hanging down, the sole faces down and the toes point forward, scaled to the thickness of the wrist); set "Leg ends in" to "Hands" and each leg ends in a hand (palm flat on the ground, fingers forward, like a hand in a handstand, scaled up to the thickness of the ankle, thumb tucked in). A hand is shorter than a foot, so the whole figure sits a little lower; the height stays the same. The fingers on the legs can be posed by dragging the fingertips too, and "Plant feet" plants the palms; the Hand gestures section only covers the hands on the arms. The animal legs of centaurs and arachnes don't change. Ready-made characters can swap too: the arms get her own shoe (scaled to the wrist, the cuff stays) and the legs get her own hand; the finger count copies or removes her own ring finger (a removed finger shrinks back into its base). They all wear shoes, so the toe count and per-limb settings have no effect on Ready-made characters.
- **Conjoined** (queen conjoined): under "Shape → Form", pick "Conjoined" and set "Direction" to "Same direction" or "Opposite", and two upper bodies are joined at the waist into one horizontal body standing on four arms, with no pelvis or legs (the settings for legs, tails, penises and the number of upper bodies are ignored). "Same direction" has both chests facing down; "Opposite" has the other one face-up with its arms reaching back to the ground. "Conjoined posture" can be Prone (standing on all four hands), On side (both upper bodies lie on their sides along one axis, the lower arm reaching forward along the ground and the upper hand propped in front of the chest), Flat (lying flat on the back with the arms out at the sides; in "Opposite" the other one lies face-down with its head raised a little) or Standing (the lower one does a handstand on both hands while the upper one stands normally). All three body styles can do it. When a ready-made pose is applied, it follows each upper body's own orientation: the hands on the ground and the spine of the upper body they support stay put, and only the heads, necks and the hands that aren't on the ground take the pose. VRM needs a humanoid skeleton with legs, so a conjoined body can't be exported as VRM (GLB works).
- **Per-arm and per-leg settings**: click an arm or a human leg on the model (the "Manual tweaks" section) and below you'll find "This one ends in" (Same as all / Hands / Feet) and "Fingers on this one" or "Toes on this one", which change only that limb; with "Also adjust the opposite side" ticked, the opposite side changes along with it. When some legs end in hands and others in feet, the figure stands on the feet, and the legs that end in hands are lengthened a little along the leg so the palms reach the ground.

![Several upper bodies: Mannequin and Anime body](docs/torsos.png)

### Body shape

- **Body style**: Mannequin (default), Anime body, Ready-made, chosen under "Start" at the top; see the next section.
- **Gender**: Female (default) or Male; only affects the Mannequin.
- **Pose**: A-pose (default) or T-pose. T-pose is handier when you want to rig bones or give the model to an image generator as a reference.
- **Sliders**: height, heads tall, build, shoulder width, bust size, waist width, hip width, limb thickness, thigh thickness, torso length, arm length, leg length, tail fluffiness and tail length. Pushed to either end they give very exaggerated cartoon proportions. When arms or legs are lengthened, the hands and feet are not stretched along with them; leg length and torso length do not change the height (the whole figure is scaled proportionally). Torso length lengthens or shortens the lower belly and only works on the Anime body (not when arms or breasts are in several rows). The sliders are grouped as Overall, Torso, Limbs and Tail; the bust, arm-length, leg-length and tail sliders also appear in their own part's card under "Parts", and dragging either copy does the same thing.
- Extra rows of arms, centaurs and arachnes make the actual height greater; go by the readout at the top.

### Hair

All three body styles can wear four ready-made hairstyles: long straight, side ponytail, bob and twin tails (taken from VRoid's old CC0 samples).

- The Mannequin and the Anime body are bald by default. Once you pick a hairstyle, the hair is turned into a colorless shell and fused with the head into one piece, so it can still be sculpted directly. The hair has no bones of its own and moves with the head as a whole.
- Ready-made characters wear their original hair by default; you can swap it for one of these four and also dye it. When several heads are clustered, each head can be dyed separately.
- **Length** (60%–150%) controls the part hanging below the tip of the nose; **Volume** (97%–120%) scales the whole hairstyle up or down.

### Mesh

- **Fused (one piece)** (default): all parts are fused into one closed mesh with smooth transitions at the joins. "Blend radius" sets how wide the transition is.
- **Separate parts (v1)**: every part is its own object; they overlap and are not fused.
- On screen you see a coarser preview, which is swapped for a finer one once you stop; the export computes a fine mesh separately.

### Undo and saving

- Undo / Redo: the buttons on the toolbar at the top, or `Ctrl + Z` / `Ctrl + Y`. The undo history is cleared when you refresh the page; the settings themselves stay.
- **Reset**: the button next to Undo / Redo in the toolbar; it puts the current character's settings back the way they were when the workshop first opened. It can be undone, and the other characters in the scene are left alone.
- All settings (including manual tweaks and the pose you set) are saved automatically in this browser.
- "Save config" in the "…" menu at the top right first asks for a file name (`oc_config` by default, then whatever you used last) and saves it as `.json`; "Load config…" reads it back.

## Three body styles

### Mannequin

The default style. It is assembled from large volumes part by part and fused into one piece; the face has only eye sockets, a raised nose and a chin. A good starting point for sculpting.

### Anime body

The head, torso, breasts, arms and legs are replaced with the shape of a ready-made anime girl base body: slender limbs, a pointed-chin head, hands with fingers and feet with toes. It is still a colorless base mesh without clothes. The first time you switch to it, about 6 MB of data is loaded.

![Anime body](docs/anime-body.png)

- Multiple heads, arms and breasts, tails, wings, all kinds of lower bodies, manual tweaks, bones and every export format work as usual, and the export is still one closed mesh.
- The body-shape sliders widen or narrow the base body from its original shape; gender and hand style have no effect on it.
- **Bust size** 0.3–3.4: toward smaller it gradually flattens; toward larger it blends between two breast shapes, this base body's small one and another base body's large one; above 2.3 the breasts gradually droop (a hanging teardrop from the side). The mannequin and the finished characters stop at 2.2.
- Hands and feet are ready-made meshes that are sewn on at the wrists and ankles after fusing, so fingers and toes stay separate at any precision.
- **Models exported with this style must be credited when you share them**; see [Assets and attribution](#assets-and-attribution).

### Ready-made

What you see and export is a ready-made anime character with hair, clothes, a face and textures. Extra heads, arms and breasts are made by copying her own piece (clothes and textures included) and attaching it; extra legs are made by copying her pelvis and legs and spreading them out; beast bodies, tails, wings, horns and animal ears are separate single-color parts.

![The ten characters to choose from](docs/characters.png)

Below "Body style" there is a row of portraits; click one to switch. Switching characters changes only the person: part counts, body shape, hairstyle, pose and expression are carried over as they are. Each character is 9–14 MB and is only loaded when you select it.

| Name on the portrait | Original name | Author | License |
| --- | --- | --- | --- |
| Silver cat: silver hair, cat ears (default) | ヴィータ | VRoid Project (pixiv) | CC0 |
| Blonde: blonde hair, side ponytail | ヴィクトリア・ルービン | VRoid Project (pixiv) | CC0 |
| Long black: long straight black hair | 千駄ヶ谷篠 | VRoid Project (pixiv) | CC0 |
| Blue hair: short blue hair, uniform | 千駄ヶ谷渋 | VRoid Project (pixiv) | CC0 |
| Brown hair: short brown hair, apron | ビビ | VRoid Project (pixiv) | CC0 |
| Rabbit ears: black braids, rabbit ears | Preset Only Rabbit - Aquamarine | 七百屋 (なおしま) | VRoid Hub terms |
| Wolf ears: short black hair, wolf ears | Kuro (Preset Nekomimi Girls) | 七百屋 (なおしま) | VRoid Hub terms; no sexual use |
| Sailor suit: ponytail, sailor uniform | 水色（ポニーテルの女の子） | 白い白米 | VRoid Hub terms |
| Orange: long orange hair, school uniform | Alice Chan | edisonlee55 (yuna0x0) | CC BY-SA 4.0 |
| Red skirt: green hair, red skirt | Kotori | Fox Jump | CC BY |
| Gradient-hair boy: orange-to-purple short hair, shirt and vest | 桜田史利矢 | VRoid Project (pixiv) | CC0 |
| Black-hair boy: short black hair, hooded jacket | HairSample_Male | VRoid Project (pixiv) | CC0 |
| Formal black-hair: black hair, red eyes, formal coat | プリセット/黒髪青年 | sin | VRoid Hub terms; modified versions must say there is an original model (written into exports automatically) |
| White-shirt boy: black hair, white shirt | 汎用少年キャラFritz | Kiritaro | VRoid Hub terms; not for politics or defamation |
| Monochrome hoodie: black-and-white, black hoodie | モノクロ男性【シンヤ】 | Nakamori Aka | VRoid Hub terms; not for crime |
| Brown knit vest: brown hair, knit vest | マロン | Pikapika | VRoid Hub terms; no sexual use |

**Character per upper body** (a boy and a girl joined at the waist, and so on): with two or more upper bodies, a "Character per upper body" row appears below the portraits, with one drop-down for Left and Right (and Middle with three). The character you pick there replaces that upper body (head, hair, arms and clothes); the hips and legs stay the character picked in the portraits. "Same as body" means no change. It works together with counts set in "Edit which upper body" (say, two pairs of arms on the boy's side). The swapped-in upper body is scaled by its spine-to-head length so both heads end up about the same height; its face has no expressions, and its hair doesn't sway in VRM exports.

**Loading your own VRM**: pick a VRM file with "Load your own VRM…" below the portraits (0.x and 1.0 both work; one made in VRoid Studio works best) and it becomes the seventeenth character; multiple heads, multiple arms, posing, expressions and hairstyle swaps all work as usual. The file is stored only in this device's browser, so on another device you need to pick it again. For VRMs made in other software, bones are matched using the humanoid bone table, and skin, clothes and hair are matched by VRoid's material names; when the matching is incomplete, the notes in the panel will tell you.

How it differs from the base meshes:

- The pieces overlap and are not fused: the export is not one closed mesh, so it isn't suited to direct sculpting or 3D printing.
- Build, thigh thickness, torso length, gender, hand style, eye count and removing the arms have no effect; the "Mesh" section doesn't apply either.
- Shoulder width, waist width, hip width, limb thickness and arm length stretch the body together with its clothes, and the patterns distort if you push them far.
- Manual tweaks follow the bones, and parts moved far away stretch like rubber where they join the body. Its tweaks are recorded separately from the base meshes'.

### Adult parts (off by default)

The "Show adult parts" switch at the bottom of "Parts" is off by default and is remembered only on this computer and in this browser; it does not travel with the config file. Once it is on, the Mannequin and the Anime body can get penises (0–6 per pelvis, side by side, stacked, fanned or in a grid) and a scrotum; "Penis state" switches between hard and soft in one click (count, layout, size and tweaks stay the same; soft is a little smaller and hangs forward and down); Pose has its own set of handles for them, and a rigged export gives each one three bones. Turning the switch off only hides them: turn it back on and the count, size, layout and posing come back as they were. The asset requires attribution; see [Assets and attribution](#assets-and-attribution).

## Manual tweaks

When the automatic placement isn't what you want, you can adjust a single part: a particular arm, a head, a tail, a horn…

1. **Select a part**: click it on the model (or choose it in the drop-down list in the "Manual tweaks" section). It gets a cyan overlay and a gizmo appears at the joint.
2. **Adjust**: drag the gizmo on the model (switch between Move / Rotate / Scale in the panel, or press W / E / R on a computer), or type an offset (cm), angle (degrees) or size (multiplier) in the panel.
3. Click empty space or press `Esc` to finish adjusting.

- Directions: X is the character's own left, Y is up, Z is forward. Rotation and scaling are around the joint (an arm around the shoulder, a leg around the hip).
- With "Also adjust the opposite side" on, left/right pairs of parts change together, mirrored.
- **Multi-select**: hold Ctrl or Shift and click a part to add it to the selection, and click it again to remove it; on a phone, tick "Multi-select" (also on the chip at the bottom left of the stage) and tap the parts one by one. "Select all of this kind" selects every part of the same kind (all arms, all legs…). The selected parts move, rotate, and scale together, each around its own joint; the gizmo and the numbers belong to the last one selected, and the others change by the same amount. With "Change left and right symmetrically" ticked, the other side is mirrored (left and right arms rise together); when the torso and an arm on it are both selected, only the torso changes and the arm follows.
- The torso carries the neck, heads, arms, breasts and wings; a head carries the eyes, horns and ears. The feet always stay on the ground.
- "Delete this part" removes the selected parts from the body (anything growing on them goes too; the torso, lower body and neck cannot be deleted, and ready-made characters are not supported). Deleted parts are listed under "Deleted"; click one to restore it.
- **Duplicate**: makes one more of the selected part (anything growing on it is copied too: a copied head brings its neck, horns and ears). The copy appears a little to the side, and you can then move it anywhere. Heads, arms, legs, breasts, tails, wings, horns, ears and eyes can be duplicated; to get rid of a copy, use "Delete this part".
- **Split into ribcage and pelvis**: with the torso selected, this button splits it into two blocks, "Ribcage" and "Pelvis and lower belly". Each can be moved, rotated and scaled on its own, and the waist between them stays smoothly joined; the pelvis takes the legs with it. Once split, the ribcage (with its head, arms and breasts) and the pelvis (with its legs) can be duplicated too: extra ribcages sit side by side on the pelvis, and the pelvis widens to hold them. "Merge back into one torso" undoes the split.
- **Attach to…**: attaches the selected part (and anything growing on it) to another part: click the button, then click the target on the model. From then on it follows the target when that is moved, rotated or scaled, and when posing; "Detach" puts it back on the part it grew on, without moving it. With "Snap to connection points" ticked, small dots appear on the model (shoulders, hips, neck base, tail base, joints); click near one and the root of the part snaps onto it, and it moves along if the body shape later changes. Releasing a dragged part with its root very close to a dot attaches it automatically.
- With several parts selected, tick "Rotate and scale as one block" to rotate and scale them around one shared pivot, keeping their positions relative to each other.
- Duplicating, splitting the torso and attaching are available on the Mannequin and the Anime body only, not on ready-made characters.
- Tweaked parts are listed under "Tweaked". "Reset this part" resets only the selected part, and "Reset all" clears every tweak; clicking a preset also clears them (you can undo).
- If you push too far (pulling an arm away from the body), the mesh breaks apart and the readout at the top shows "The mesh has split into N pieces".

## Pose

Click "Pose" on the left of the toolbar and a set of handles lights up on the joints; drag them to pose the figure. Click "Shape" to go back and keep editing the body. What you see and export in "Shape" is always the rest pose; what you see and export in "Pose" is the posed figure. All three body styles can be posed.

![Posing](docs/pose-overview.png)

**Handles**: drag one and the handle follows the mouse; click it and a rotation ring appears, which turns the segment from that joint outward. For any handle except elbows and knees (the small white ones on fingertips and toes too, for fine control of where they point) you can swap the ring for move arrows ("Gizmo" in the panel, or W to move and E to rotate on a computer) to shift it along one direction at a time: forward/back, left/right or up/down relative to the body. Your choice is remembered.

| Handle | Where | What dragging it does |
| --- | --- | --- |
| Large cyan circle | Hands, feet, pelvis | Drag a hand or foot and the elbow or knee bends by itself; if it can't reach, the body follows. Drag the pelvis and the whole figure moves while the feet stay pinned in place |
| Yellow diamond | Elbows, knees | The hand or foot stays put and the elbow (knee) swings to the side you drag toward |
| Small white circle | Waist, chest, neck, head, shoulders, hip joints, toe tips | Rotates that bone: bend over, tilt the head, shrug (drag further and the upper body leans with it), stand on tiptoe |
| Small circle at an end | Tail tips, wing tips; on Ready-made characters, hair tips, skirt hems and sleeve cuffs | The whole chain bends toward it |

**The "Pose" section**:

- **Show which handles**: when there are so many handles that they get in the way, fold away the groups you don't need. The finger group and the hair-and-hems group are folded by default.
- **Keep in place**: by default the feet stay planted on the ground and the hands follow the body; select a hand or foot to pin or release it on its own ("Keep this in place when dragging elsewhere").
- **"Arm pairs"**: with two or more arm pairs, pick "Together" and whichever pair you drag, the other pairs copy it (left and right separately; arms on the same torso stay staggered); pick "Separate" to pose them one by one.
- **"Left → Right" / "Right → Left", "Flip horizontally", "Drop to ground"**.
- **Plant feet**: each foot drops straight down to the ground where it is, with the sole flat, and the leg bends to match; if a leg can't reach the ground (jumping, on tiptoe), the whole figure comes down. The upper body doesn't move, and on a multi-legged body every leg is planted.
- **Drape**: after lying down, bending over or sitting, click it and a Ready-made character's hair, skirt and sleeves fall under gravity and stop outside the body and the ground when they touch them. Tick "Drape tails too" to let the tail hang as well.
- **"Save pose" / "Load pose…"**: asks for a file name (`oc_pose` by default) and saves the pose as `.json`, which can be applied to other characters and other body styles (matched by bone name).

**Hand gestures**: the two hands, the left hand, the right hand, or one particular pair of arms; 16 ready-made gestures (Fist, Peace, OK, Thumbs up…), one slider for each of the five fingers; turn on the "Fingers" handles to drag the fingertips directly.

**Expression & gaze** (Ready-made characters only): seven expressions, closing one eye, mouth shapes and fangs; gaze sliders and "Look at camera". Several heads can each have their own expression, and so can the two upper bodies of a conjoined body.

**Pose library**: 60 poses (8 soft standing poses, plus standing, walking, running, jumping, crouching, sitting, lying down, punching, sword swinging…). They are sorted into Standing, Everyday, Moving, Sit / lie and Combat, with one group shown at a time (or All). Click one to apply it and drop the figure to the ground; "Random pose" picks one from the group you are looking at. Before you click you can set, under "Apply options":

- which parts it is applied to (head, torso, left and right arms, legs); parts you leave unticked stay as they are;
- which pair of arms it is applied to (several pairs of arms can each take a different pose);
- the strength, 10%–100%.

Centaurs and arachnes only take the pose from the waist up; extra arms follow the first pair on the same side.

A few rules:

- Bone lengths don't change; there are no joint limits, and nothing stops clipping.
- For base meshes (the Mannequin, and the Anime body with arms gathered at the shoulders or with several upper bodies), once you let go the mesh is re-fused to match the pose (in under a second, and a second or two later it is swapped for a finer one). While you drag you see a preview where the shoulders bulge and skin is stretched between the arms; go by what you see after you let go.

### Camera, lighting and reference images

These only affect how things look on screen and in screenshots, not the exported model:

- **Camera & lighting**: which side you look from, FOV (10°–80°), the direction and height of the main light, and the ground shadow.
- **Reference images**: put your own front and side design sheets upright behind the model and adjust the body shape and pose against them. When you pick an image it is aligned automatically to the same height as the model, and a white paper background is cut out to transparency; you can adjust size, position and opacity, or lay it over the model to compare outlines. Images are stored only in this browser.

## Several characters (scene)

The "Scene" tab puts several characters in one scene, each with its own settings and pose:

- **New character** adds a default base mesh; **Copy current** copies the current one, pose included. Both stand to the right. "Open scene…" with a single-character config file also adds it.
- You edit one at a time: the panel, undo and posing only apply to the current one (each character has its own undo history). The others stay where they are, shown in their posed form; one you just changed shows as a gray silhouette until it's rebuilt in the background.
- Click another character in the scene, or its name at the top left of the 3D view, to switch to it.
- **Placing**: drag the ring under a character's feet to move it, and the small ball on the ring to turn it (hold Shift for 15° steps); or use the left/right, front/back and facing sliders in "Scene". "Show all" and "Show current" change what the camera frames.
- **Save scene** saves every character and where it stands as one file; opening a scene file with "Open scene…" replaces all current characters (it asks first).
- **Export**: with several characters, the export panel adds "Current / Whole scene". For the whole scene every character is rebuilt at export quality (posed ones as posed); the GLB has one group per character in its place, and the rigged GLB one rig per character; OBJ and STL are written together. VRM exports only the current one. Screenshots already show the whole view.
- There is no limit on the number of characters; many of them will slow things down.
- **Characters never fuse together**: however close they stand, each is its own mesh and they just overlap. When they overlap, the readout says with whom and where; "Move apart" in "Scene" steps away. While posing, hands and feet stop at other characters' surface (can be turned off in "Scene").
- **Two-person poses**: in "Scene", pick who to pose "With", then click Hold hands, Arm on shoulder, Back to back, High five, Hold both hands or Hug. The current character stays put, the other one moves next to it, both change pose and their hands reach over to touch; each of them can undo it as one step. Extra arms keep their pose; the first pair of arms is used.

## Props (scene)

Further down the "Scene" tab is "Props": things for poses to rest on. Props belong to the scene, not to any one character.

- **Placing**: five basic shapes (Pole, Box, Stand, Ball, Wall); "Ready-made furniture" has 24 low-poly pieces (chairs, sofas, beds, tables…) and 16 textured "Realistic" ones. Realistic props are not part of the installer: each one is downloaded when you click it (0.4–4 MB) and then stays on this device.
- **Importing your own**: the last group under "Ready-made furniture" is "Mine"; click "Import…" and pick a model file: GLB, glTF, OBJ, STL or FBX, or a zip that contains one. If the model comes with .bin, .mtl or texture files, select them together; on a computer you can also drag files or a whole folder into the window. The import dialog lets you "Stand upright", set the size, name it and choose a category; with Seats, Beds or Tables chosen, the one-click actions find the seat, bed surface or table top from the shape. Files are kept on this device and are not uploaded; saves only record which asset was used, so on another device you need to import the same file again.
- **Adjusting**: click a prop in the 3D view to select it, then drag the arrows to move, the rings to turn and the cubes to scale; the panel takes numbers for position, angle and size, and a colour (a realistic prop needs "Paint grey" ticked first). "Drop down" drops it onto the floor or the prop below, "Upright" clears the tilt, and a pole has "Lay flat / Stand up".
- **One-click actions**: with a prop selected, the row under Make "character": Sit on it, Lie on it, Hands on top, Hold it, Lean back on it, Hang (needs a horizontal pole), Wrap legs (needs an upright pole); four more bring the prop to the character instead: Carry, Carry in both hands, Hug and Lift overhead. The character stays where it stands, the prop comes to the hands (or the chest) and follows from then on. For a horizontal bar overhead, Hold it stands underneath and reaches up to grip it (a bus handrail). Greyed-out buttons say why in their tooltip. They only work for a body with one pair of legs (any number of arms and heads); pose other bodies by hand.
- **Following**: after sitting, lying, leaning, hanging or wrapping, the whole figure follows the prop when you move or turn it; with Hands on top and Hold it, the hand holds the prop. Poses you made yourself can be attached too: select the prop and click "Make … follow it", or pick a hand or foot in Pose and click "Grab …" or "Stand on …". A hand or foot attached this way follows the prop's orientation as well: turn or tilt the prop and the palm or sole turns with it; it stays on the prop when you drag the rest of the body, and once the arm is straight the body is held back. When you grab, the palm turns towards the prop (a pole is gripped) and the fingers close around its shape, and a foot is laid flat on the surface; a gripping hand has a "Grip" slider, and at 0 the fingers are yours to pose; a hand that grips a bar also has "Grip style" to switch between overhand and underhand (the palm flips over, the prop stays put). With "Snap" ticked under Pose (the default), a hand or foot dragged close to a prop snaps onto it and a ring lights up on the prop; let go and it grabs, no button needed. Thin parts such as chair legs and rails are gripped like a pole, and fingers pointing over a table edge hook onto the edge. Pick a hand or foot that holds a prop and tick "Prop follows this hand" to carry it: drag the hand, drag the body, move the character or change the pose and the prop comes along; untick it and the prop stays where it is with the hand still on it. Put the other hand on it too and it is carried with both hands: drag the carrying hand and the other hand comes along; drag the other hand and the prop swings around the carrying hand, and pulling the hands apart makes that hand let go. Select the prop and click "Make … hug it" and the prop follows the chest instead (bending and twisting take it along). A prop can follow only one place. Each attachment can be released under "Attached to it".
- **While posing**, hands, feet and hips stop at the surface of a prop; when the body cuts into a prop, the readout and the "Props" section say so.
- **Saving**: "Save scene" includes the props, "Save config" does not. When the character is attached to props, "Save pose" takes those props along, and loading asks whether to place them too.
- **Export**: exporting the "Whole scene" includes the props by default ("Include props" can be unticked), and realistic props keep their textures in the GLB; exporting only the current character, or a VRM, leaves them out.
- Undo and redo take prop changes and character changes in the order they were made.

## AI assistant (off by default)

Say what you want in plain words ("three heads, six arms, nine tails", "make the legs a bit longer", "raise the arm I circled") and the assistant changes the settings for you. Tick "Turn on the AI assistant" in the "⋯" menu at the top right, and an "AI assistant" button appears at the top.

- **You bring your own key**: in the assistant window's settings pick a provider (DeepSeek, Kimi, Zhipu, Claude, OpenAI, OpenRouter and others, or "Custom (OpenAI-compatible)" for an address of your own such as a local Ollama) and paste the API key you got from that provider. The cost is charged to your own account; the key is stored only on this device and sent only to the provider you picked.
- **What it can do**: change part counts, layouts, body shape, hair and body style, and tweak a single part. It can also place and move props in the scene and make the character sit on, lie on or hang from one. After each turn it lists what changed, and "Undo this round" takes it all back at once. It cannot save or export files and does not touch your files.
- **Circle it**: "Circle it" at the bottom left of the input box lets you draw red circles on the 3D view to show which part "here" means; models that can read images also get a screenshot.
- **Conversations** are stored on this device, so you can pick one up again later; while it is working you can add a message or press "Stop".
- **exe and Android app**: requests to the provider are forwarded by the app shell. Installers from before 2.8 do not have this (apart from Claude, most providers will not connect); installing the new installer once fixes it. The plain web version only works with providers that allow cross-origin requests (Claude does).

## Export

Click "Export" on the right of the toolbar and pick a format (in portrait on a phone it's the round download button on the right). After you click, wait for the message that pops up to say it's done; the file is in your browser's download folder.

| Button | File | What's in it | When to use it |
| --- | --- | --- | --- |
| "Export base mesh (GLB)" | `oc_basemesh.glb` | Mesh | For sculpting; the most common choice |
| "Rigged GLB" | `oc_basemesh_rigged.glb` | Mesh + skeleton + weights | When you want to pose or animate right away |
| "VRM" | `oc_basemesh.vrm` | Mesh + skeleton + weights + humanoid bones, T-pose | For VTuber software, VRoid Hub and Unity |
| "OBJ" | `oc_basemesh.obj` | Mesh, quad faces kept | When you want quad faces, or the other software doesn't read GLB |
| "STL" | `oc_basemesh.stl` | Mesh | 3D printing |
| "PNG" | `oc_basemesh.png` | The current view, transparent background | To show someone, or as a reference for an image-generation model |

Files from a Ready-made character are named `oc_character…` and include textures (except OBJ and STL).

- Units are meters. GLB and OBJ are Y-up and face +Z, and Blender converts them automatically on import; STL is written Z-up directly, and slicers usually read it as millimeters, so scale it up 1000×.
- Exporting from "Shape" gives the rest pose; exporting from "Pose" gives the posed figure. A posed base mesh is still one closed mesh, and the STL can be printed as is.
- **VRM**: a small dialog pops up for a name, an author and the license terms. The export is VRM 0.x and the rest pose is a T-pose; only the first pair of arms, the first head and the first pair of legs go into the humanoid bone table, and extra parts just follow the body; tails are spring bones and will sway. Ready-made characters bring along the original character's textures, expressions and swaying hair and skirts, and the license follows the original character's terms. Separate-parts mode, bodies with no arms, and bodies with only one leg can't be exported.
- Assets that require attribution (see "Assets and attribution" below) are written into the file automatically when you export.

## Import into Blender

1. Open Blender and choose **File → Import → glTF 2.0 (.glb/.gltf)**, then select `oc_basemesh.glb`. For OBJ it is **File → Import → Wavefront (.obj)**, and for STL **File → Import → STL (.stl)**; use the default settings for all of them.
2. The model sits at the world origin with its feet on the ground. Press Numpad `1` to switch to the front view.

- In fused mode there is only one object, `OC_BaseMesh`, a single closed mesh with scale 1. Select it and switch the mode at the top left to Sculpt Mode, and you can sculpt right away.
- It's usually over a hundred thousand triangles, and a few hundred thousand with many parts. If that's too dense, add a Decimate modifier or use Remesh.
- In separate-parts mode every part is its own object (`Torso`, `Head_01`, `Arm_02_L`…). To merge them into one: click the torso, press `A` to select all, press `Ctrl + J` to join, then add a Remesh modifier (Voxel, size around `0.01`) and apply it.
- The textures of a Ready-made character only show when you switch the viewport to Material Preview or Rendered.

### Rigged files

After importing `oc_basemesh_rigged.glb` you get an armature `OC_Rig` with the mesh parented under it, carrying an Armature modifier and weights. The bones come in as little spheres; if you'd rather see octahedral bones, tick "Disable Bone Shape" in the import options on the right (in the bones / skin section).

The bones are named after VRM / Unity Humanoid conventions; `_L` / `_R` are the character's own left / right:

| Part | Bones |
| --- | --- |
| Spine | `Hips` → `Spine` → `Chest` → `UpperChest` → `Neck` → `Head` |
| Arms | `Shoulder_L` → `UpperArm_L` → `LowerArm_L` → `Hand_L` |
| Fingers | Three segments each: `Thumb1_L` → `Thumb2_L` → `Thumb3_L`; `Index`, `Middle`, `Ring` and `Little` work the same way |
| Legs | `UpperLeg_L` → `LowerLeg_L` → `Foot_L` → `Toes_L`; legs on the center line have no `_L` / `_R` |
| Extra parts of the same kind | They get a number: the second pair of arms is `UpperArm_L.002`, the second head is `Head.002`, the second pair of legs is `UpperLeg_L.002` |
| Tails | 5 segments each: `Tail_01_01` … `Tail_01_05` |
| Wings, animal ears | `Wing_01_L`, `Ear_01_L` |
| Lower body behind | `LowerBody_01`, `LowerBody_02` … (centaur, humantaur, tandem, gathered at the pelvis); an arachne's abdomen is `Abdomen` |
| Several upper bodies | Each upper body has its own spine chain: `Spine_L`, `Chest_L` …, and the right one has `_R` |

**Checking the weights**: select the armature, press `Ctrl + Tab` to enter Pose Mode, click a bone and press `R` to rotate it and see whether the mesh follows; when you're done, press `A` to select all and `Alt + R` to clear the rotations. Or switch the mesh to Weight Paint mode and click the bone names under Vertex Groups to see the colors (red means it follows completely).

- The weights are computed automatically: good enough for checking poses, but proper animation needs touching up.
- When a joint bends hard it collapses: tick **Preserve Volume** in the mesh's Armature modifier, which makes it look like what you get when posing in the workshop. This setting can't be saved into the GLB, so you tick it yourself.
- If creases form on the inside of a joint, add a Corrective Smooth modifier below the Armature modifier to smooth them out.

## Using it with Tripo

The base mesh has no face, hair or clothes; those still have to come from Tripo. Where the base mesh can help:

1. **As a body reference for image generation**: with multi-limbed bodies, an image-generation model easily gets the number of arms and where they attach wrong. Switch to T-pose, take one screenshot each from "Front", "Side" and "Back", and hand them over together with the character design, telling it to follow only the body structure and not to copy the white, featureless look.
2. **As a scaffold for placing parts in Blender**: Tripo generates one part at a time, so you have to duplicate and place extra arms and heads yourself. Import a base mesh in separate-parts mode, where every arm and every head is its own object, scale Tripo's parts and line them up with the matching positions (`G` to move, `R` to rotate, `S` to scale), and then `Ctrl + A` → All Transforms.
3. **Giving a multi-limbed character a skeleton and weights**: Tripo's auto-rigging only has the standard humanoid skeleton. You can transfer the weights of the rigged base mesh to Tripo's body:
   1. Import `oc_basemesh_rigged.glb`, align Tripo's body onto the base mesh, then `Ctrl + A` → All Transforms.
   2. Select the body and choose **Add Modifier → Edit → Data Transfer**: set Source to `OC_BaseMesh`, tick Vertex Data, enable Vertex Groups, set Mapping to Nearest Face Interpolated, click Generate Data Layers, and then apply the modifier.
   3. Click the body first, then `Shift`-click the armature `OC_Rig`, and press `Ctrl + P` → Armature Deform (not the one with "Automatic Weights").
   4. Try a few poses. Places where the clothes are far from the body (skirt hems, wide sleeves) have to be fixed by hand.

   These steps have been tried in Blender with other meshes, not with a real Tripo model.
4. **Upload straight to Tripo**: use `oc_basemesh.glb`, the one without bones. This hasn't been tried with an actual upload; go by the limits stated on its page for the face count.

## FAQ

**The terminal says "'npm' is not recognized as an internal or external command".** Node.js wasn't installed properly, or you didn't reopen the terminal after installing it.

**The browser didn't open automatically, or it opened a port other than 5173.** Look at the address after `Local:` in the terminal and open that in your browser.

**When switching to the Anime body or a Ready-made character, a message says it can't reach the workshop program.** The page is still open, but the `npm run dev` window or the exe window has been closed. Open the program again and go back to this page; it will retry by itself.

**The left side is empty and says the 3D view could not start.** WebGL is not enabled in your browser. Switch to a recent Edge or Chrome, or turn on the browser's "hardware acceleration".

**The model lags a beat behind the sliders, or the CPU suddenly maxes out.** The fused mesh is computed in the background on several threads, so with many parts you wait a fraction of a second to a second, and the CPU goes idle again when it's done. For a more responsive feel, switch to "Separate parts (v1)", pose it, and then switch back.

**"The mesh has split into N pieces" shows up after the readouts.** Some part isn't connected to the body, most likely pulled away by a manual tweak. Move it back, or click "Reset all".

**I want to start over.** Click "Standard humanoid" in the presets; the body-shape sliders you have to drag back yourself. To wipe everything, press `F12` to open the console, type `localStorage.clear()`, press Enter, and refresh the page.

## Known limitations

- **The face is very simple**: the Mannequin has only eye sockets, a nose and a chin; on the Anime body the eyes are two shallow dishes and the mouth is a shallow line. In the browser the eyes are only position markers and are not in the exported mesh. A base mesh is a starting point for sculpting, not a finished piece.
- **The weights are computed simply**: good enough for checking poses, but animation needs touching up. A "Rigged GLB" holds the rest-pose mesh with weights, so places where joints turn a lot come out stretched; for a finished posed figure, export the GLB / OBJ / STL without bones.
- **Posed joints look like those of a ball-jointed doll**: each segment of an arm or leg turns as a whole, with a round filler at the joint and no muscle shapes. Where parts overlap (an arm passing through the body), they merge into one piece when re-fused. In a few poses a hand can't be sewn on and sits separately in its old place, and the export tells you the mesh is in several pieces.
- **Posing doesn't prevent clipping and has no joint limits.** "Drape" is solved in a single step, not a cloth simulation, so strands of hair can pass through each other.
- **The extra parts are fairly rough**: extra necks, the shoulders of the second and later rows, beast bodies and the section of waist in the middle of a humantaur are all just large volumes, to be sculpted further in Blender.
- **A Ready-made character is not a base mesh**: the pieces overlap and are not fused, the body shape is forced by stretching, and beast bodies are in a different style from her. Expressions are baked into the mesh on export and can't be dragged again as shape keys.
- **There are only four ready-made hairstyles**, and you can't edit them strand by strand.
- **Things that haven't been tried**: an exported VRM has only been checked in Blender's VRM add-on, not opened in software like VSeeFace or Warudo; no model has actually been uploaded to Tripo; the Android package has only been tried on an emulator, and the phone web layout has only been simulated on a computer; none of it has been tried on a real phone.

## Assets and attribution

All the ready-made assets used in the workshop allow redistribution. Download links, licenses and checksums of the originals are recorded in [`assets/source/README.md`](assets/source/README.md), and the list of Ready-made characters is in `src/character/roster.ts`.

Licence notices for the open-source libraries used (three.js, pi and the providers' SDKs) are in `third-party-licenses.txt` in the build output (generated by `npm run build` and shipped with the exe and apk).

**Attribution required** (it is already written into exported files automatically; please keep it when you pass them on):

| When used | Attribution |
| --- | --- |
| Anime body | Foot mesh © Fox Jump (Kotori), CC BY; the torso contours were informed by Fly_jkey's "Woman", CC BY 4.0 |
| Ready-made character "Orange" | Alice Chan © edisonlee55, CC BY-SA 4.0 (anything you modify and redistribute must also be released under CC BY-SA 4.0) |
| Ready-made character "Red skirt" | Kotori © Fox Jump, CC BY |
| Ready-made character "Formal black-hair" | プリセット/黒髪青年 © sin (VRoid Hub); the author asks modified versions to say there is an original model |
| Adult parts | The penis and scrotum come from "DJP Male Base Mesh Mark 03" © Death Joe Productions, CC BY 4.0 |

**No attribution required**: the Anime body, the first five Ready-made characters and the four hairstyles come from VRoid Studio's old samples (pixiv, CC0); the ready-made poses come from Quaternius's Universal Animation Library 1 and 2 (CC0); the breast shape and torso contours also drew on Death Joe Productions' base body and Blender's official Human Base Meshes (CC0); the ready-made furniture props come from Kenney's Furniture Kit (CC0), and the realistic ones from Poly Haven (CC0). The three characters Rabbit ears, Wolf ears and Sailor suit follow the terms their authors set on VRoid Hub: modification, redistribution and commercial use are allowed, and no attribution is needed (Wolf ears must not be used for sexual depictions; the author of Sailor suit additionally forbids use for NFTs, politics and religion).

## Development

```powershell
npm run dev        # dev server
npm test           # unit tests (Vitest)
npm run typecheck  # type check
npm run build      # build into dist
npm run pack       # build the exe and zip, placed in release
npm run apk        # build the Android package, placed in release
npm run accept -- <output folder>   # acceptance images, see docs/accept/README.md
```

Run the `.ts` scripts in `tools/` with `node tools/run.mjs tools/<script>.ts`, and `.mjs` ones directly with `node tools/<script>.mjs`. The asset-processing scripts normally don't need to be run, and the original assets (`assets/source/`) are not in the repository:

| Script | Produces |
| --- | --- |
| `build-anime-body.mjs` → `build-torso.ts` → `build-chest.ts --write` | The Anime body, `public/anime/body.bin` (run in this order) |
| `build-hand.ts`, `build-foot.ts` | The ready-made hands and feet |
| `build-hair.mjs` | Hair |
| `build-characters.ts` | The slimmed-down Ready-made characters, `public/character/*.vrm` |
| `build-poses.ts`, `build-soft-poses.ts` | The ready-made poses |
| `build-genital.ts` | Adult parts |
| `build-props.ts` | Ready-made furniture props `public/props/lowpoly.bin` |
| `build-props-real.ts` | Realistic props (not in the installer; built into `.props-store/` and uploaded to the download site at release) |

Things that exist only on the dev server (they are not in the built web page, the exe or the apk):

- **Clipping check**: after the parameters stop changing, it automatically checks whether parts clearly poke into other parts; if so, an orange "dev notice" appears at the top left, and the list is in the browser console.
- **Monitoring and test interface**: `npm run agent -- model|eval|shot|logs` reads the running page; see [docs/agent-monitor.md](docs/agent-monitor.md).
- **Notes**: "Annotate" at the bottom left of the 3D view lets you draw red circles and saves them into `notes/` (not in the repository); view them with `npm run agent -- notes latest`.

**Conventions**: units are meters, Y is up, the character faces +Z; `_L` / `_R` are the character's own left / right. Parsing, placement, meshing, skeletons and file writing are all pure functions that don't touch the UI; the UI lives only in `src/main.ts` and `src/view/`.

| Path | Contents |
| --- | --- |
| `src/model/` | The `BodySpec` data model, presets, manual tweaks, undo / redo |
| `src/parser/` | Text ↔ part counts |
| `src/geometry/` | Placement (`layout.ts`, the rules for multiple heads and arms in `bodyPlan.ts`, the Anime body in `animeLayout.ts`), heads, hair, the clipping check, and the meshes for separate-parts mode |
| `src/sdf/` | Distance-field fusion: compiling the field, extracting the mesh with Surface Nets, background and helper threads, re-fusing after posing, sewing hands and feet onto the body |
| `src/anime/`, `src/hair/` | The Anime body, the ready-made hands and feet, adult parts, and the hair worn by base meshes |
| `src/character/` | Ready-made characters: reading VRM, assembly, hairstyle swapping and dyeing, expressions, tweaks, beast bodies, writing GLB / VRM |
| `src/rig/` | Skeleton and automatic skinning |
| `src/pose/` | Posing: pose data, full-body IK, handles, fingers, the ready-made poses |
| `src/io/` | Reading and writing GLB, OBJ, STL and VRM, downloads |
| `src/view/` | The 3D viewport, the gizmo, the posing handles |
| `src/dev/` | The monitoring interface and notes, available only on the dev server |
| `tools/` | Asset processing, packaging (exe, apk), acceptance images, the command line for the monitoring interface |
| `tests/` | Unit tests |
| `docs/` | Screenshots, comparison images, and the plans for several large changes (`rework-plan.md`, `vrm-plan.md`, `genital-plan.md`, `perf-plan.md`) |
