# Monster Arena (WebXR + Multiplayer)

Ein simples asymmetrisches Browser-Spiel:

- **VR-Spieler** steht in der Mitte und hat eine Pistole (rechter Controller, Trigger = schießen).
- **PC-Spieler** sieht die Arena von oben und spawnt per Klick Monster auf dem gelben Ring. Die Monster laufen auf den VR-Spieler zu.

Es gibt keinen eigenen Server. Die Seite ist rein statisch (GitHub Pages), die Spieler verbinden sich per WebRTC
über [PeerJS](https://peerjs.com). Der öffentliche PeerJS-Server wird nur für den Verbindungsaufbau gebraucht.

## Spielen

1. PC: Seite öffnen → **„PC: Monster-Meister“** → 4-stelliger Code erscheint.
2. VR-Brille: Seite im Browser öffnen → Code eingeben → **„VR: Beitreten“** → **ENTER VR**.
3. PC: Klick auf die Arena = Monster an dieser Stelle des Rings, Leertaste = zufälliger Spawn, R = Neustart.

Ohne Brille kann man die VR-Seite am Desktop testen: Maus ziehen = umsehen, Klick = schießen.

## PC-Vorschau und Hintergrundbetrieb

Oben rechts zeigt der PC die Blickrichtung des VR-Spielers samt Waffe und Schüssen. Ein grüner Punkt bedeutet, dass die Kopfposition übertragen wird. Die Vorschau wird aus den Spieldaten in 16:9 gezeichnet. Der Bildausschnitt kann von der Brille abweichen. Auf der Karte zeigt der blaue Kegel die Blickrichtung.

Die Bewegung der Zombies und der Schaden laufen auf dem PC in einem Web Worker weiter, auch wenn ein anderer Tab aktiv ist. Der Raum muss geöffnet bleiben. Wenn der Browser die Seite vollständig einfriert oder der PC schläft, kann die Übertragung pausieren.

## Hosting

GitHub Pages: *Settings → Pages → Deploy from a branch*, Branch wählen, Ordner `/ (root)`.
WebXR braucht HTTPS, das liefert GitHub Pages bereits mit.

Lokal: `npx serve .` (für VR auf der Brille aber HTTPS nötig).

Optional eigener PeerJS-Server: `?peerhost=HOST&peerport=PORT&peerpath=/&peersecure=1` an die URL hängen.
