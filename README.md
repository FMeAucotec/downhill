# DOWNHILL — Extreme 3D Alpine Action Game

Actiongeladenes 3D-Downhill-Browsergame auf Basis von **Three.js (WebGL, PBR & GLSL-Terrain-Shader)** – optimiert für **Desktop & iPhone / Mobile Safari** ohne Build-Step.

## Highlights & 3D-Realismus

- **Prozedurale 3D-Alpenwelt (3.200 m Abfahrt):**
  - Per-Pixel GLSL-PBR-Terrain-Shader (`onBeforeCompile`) mit geschichtetem Granitfels an Steilwänden, Sastrugi-Schneeverwehungen, Sonnen-Glitzern im Pulverschnee und ausgefahrenen Schotter-Spurrillen.
  - Durchgehende erodierte Hochgebirgs-Massive (Ridged Multifractal) statt einfacher Low-Poly-Kegel sowie vielschichtige, schneebedeckte 3D-Fichten mit Nadelzweigen.
- **Volumetrische 3D-Billboard-Partikel & Physik-Splitter (volle Darstellung auch auf iPhone/iOS Metal):**
  - **Schnee:** Permanenter 3D-Schneesturm + faserige Pulverschnee-Fontänen hinter den Stollenreifen.
  - **Staub:** 3D-beleuchtete Schotter- und Erdstaubwolken mit Eigenbeschattung.
  - **Rauch:** Heißer Reifen- und Bremsrauch (mit glühenden Bremsscheiben), orangefarbener Signal-Rauch an Schanzen/Checkpoints und tiefschwarzer Rauch + Feuerbälle aus explodierenden Fässern.
  - **Splitter:** Scharfkantige gebrochene 3D-Holzplanken & Holzsplitter, facettierte Gletschereis-Scherben, Felssplitter und Funken mit Schwerkraft und Abprallen am Hang.
  - **Blut:** Direktionale Blutfontänen, 3D-Blutnebel, Linsen-Blutspritzer und **bleibende nasse 3D-Blutlachen im Schnee**.
- **2 Kameramodi:** Tiefliegende Action-Verfolgerkamera & **First-Person GoPro-Cockpit-Cam** (mit Handschuhen am Lenker, Hydraulik-Bremshebeln, Kashima-Doppelbrückengabel und Vorderreifen im Blick).

## Steuerung (iPhone / Touch & Desktop)

### iPhone & Touch-Geräte
- **Auto-Gas:** Automatische Beschleunigung bergab.
- **Links (Analog-Lenkpad oder linke Bildschirmhälfte):** Links/rechts tippen oder den Daumen stufenlos ziehen für präzises Carven.
- **Optional Gyro-/Neigungssteuerung (`📱 Touch / Neigen`):** Steuerung durch Neigen des iPhones.
- **Rechts:** Ergonomische Multi-Touch-Buttons für **SPRUNG / DRIFT**, **BOOST** und **BREMSE**.

### Desktop (Tastatur)

| Taste | Aktion |
| --- | --- |
| `W` / `↑` | Treten & Aero-Tuck (Beschleunigen) |
| `A` `D` / `←` `→` | Lenken / Carven (in der Luft: Tailwhip) |
| `Leertaste` | Drift (mit Lenkung am Boden) / Bunny-Hop |
| `Shift` | Adrenalin-Boost |
| `S` / `↓` | Hinterrad-Bremse |
| `C` | Kamera wechseln (Verfolger / Cockpit) |
| `Q` | Grafikqualität (`Ultra` / `Hoch` / `Mittel`) |
| `M` | Ton an / aus |
| `R` | Neue Abfahrt vom Gipfel |

## Lokal starten

```bash
npm start
```

Anschließend im Browser öffnen: **http://localhost:8080**
