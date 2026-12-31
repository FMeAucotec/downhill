# DOWNHILL — Extreme 3D Alpine Action Game

Actiongeladenes 3D-Downhill-Browsergame auf Basis von **Three.js (WebGL, PBR & Post-Processing)** – ohne Build-Step direkt im Browser lauffähig.

## Highlights & 3D-Partikeleffekte

- **Realistische 3D-Alpenwelt (3.200 m Abfahrt):** Prozedurales PBR-Terrain mit Micro-Normal- & Roughness-Maps, Echtzeit-Schatten (`PCFSoftShadowMap`), ACES-Filmic-Tonemapping, HDR-Umgebungsreflektionen und `UnrealBloom`.
- **Schnee:** Permanenter 3D-Alpen-Schneesturm sowie dichte Pulverschnee-Fontänen und Schneebrocken hinter den Reifen.
- **Staub:** Volumetrische Schotter- und Erdstaubwolken auf Geröllpassagen, bei Landungen und beim Durchbrechen von Hindernissen.
- **Rauch:** Heißer Reifen- und Bremsscheiben-Rauch beim Driften (inkl. rot glühender Bremsscheiben), orangefarbener Signal-Rauch an Schanzen & Checkpoints sowie tiefschwarzer Explosionsrauch aus brennenden Fässern.
- **Splitter:** Echte physikalische 3D-Splitter (`InstancedMesh`) mit Rotation, Schwerkraft und Abprallen am Hang – lackierte Holzplanken & Holzsplitter, spiegelnde Gletschereis-Splitter, Felssplitter und Funken.
- **Blut:** 3D-Blutnebel, ballistische Bluttropfen und **permanente 3D-Blutlachen auf der Schneedecke** bei Stachel-Treffern, Rivalen-Takedowns und Ragdoll-Stürzen.
- **2 Kameramodi:** Dynamische Action-Verfolgerkamera & **First-Person Helm-Cam** (`[C]`).
- **Prozeduraler Web-Audio-Sound:** Fahrtwind, Reifen-Untergrund (Schnee/Eis/Schotter/Fels), Drift-Quietschen, berstendes Holz, klirrendes Eis und Explosionen.

## Steuerung

| Taste | Aktion |
| --- | --- |
| `W` / `↑` | Treten & Aero-Tuck (Beschleunigen) |
| `A` `D` / `←` `→` | Lenken / Carven (in der Luft: Tailwhip) |
| `Leertaste` | Drift (mit Lenkung am Boden) / Bunny-Hop |
| `Shift` | Adrenalin-Boost |
| `S` / `↓` | Hinterrad-Bremse |
| `C` | Kamera wechseln (Verfolger / Helm-Cam) |
| `Q` | Grafikqualität (`Ultra` / `Hoch` / `Mittel`) |
| `M` | Ton an / aus |
| `R` | Neue Abfahrt vom Gipfel |

## Lokal starten

Voraussetzung: Node.js (oder ein beliebiger statischer HTTP-Server wie `python3 -m http.server`).

```bash
npm start
```

Anschließend im Browser öffnen: **http://localhost:8080**
