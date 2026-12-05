# Bloom 🌹
Rosa ASCII animata in 3D. Nessuna dipendenza: solo HTML, CSS e JavaScript.

## Struttura
```
rosa/
├── index.html      struttura della pagina
├── manifest.webmanifest icone e impostazioni per l'installazione
├── assets/
│   ├── icons/      favicon e icone per la schermata Home
│   └── images/     immagine originale di Midori
├── css/style.css   stili
├── js/config.js    impostazioni (testi, loop, data di sblocco) ← qui si personalizza
├── js/main.js      animazione e interazione
└── README.md
```

## Provare in locale
Apri `index.html` nel browser (oppure in VS Code con l'estensione "Live Server").

## Icona e schermata Home
Le icone di Midori sono collegate come favicon e icone per l'aggiunta alla schermata Home. Per installare il sito, aprilo da un indirizzo HTTPS e usa l'opzione del browser per aggiungerlo alla schermata Home.

## Personalizzare
In `js/config.js`:
- `phrase`: il testo che riempie i petali
- `intro`: la scritta digitata all'inizio
- `loop`: `true` per farla aprire e chiudere all'infinito
- `unlockAt`: es. `"2027-01-15T00:00:00"`; fino a quella data resta un bocciolo con il conto alla rovescia

Aggiungi `?t=6.5` all'URL per bloccare l'animazione su un istante preciso.

## Come si usa
Trascina col dito (o col mouse) per far girare e inclinare la rosa. Dopo 18 secondi senza tocchi riparte la rotazione automatica. Doppio tocco per rivedere l'animazione dall'inizio.

## Pubblicare su GitHub Pages
1. Crea un repository (es. `rosa`) e carica tutta la cartella, mantenendo `css/` e `js/` come sono
2. Settings → Pages → Source: "Deploy from a branch" → `main` / `/ (root)` → Save
3. Dopo circa un minuto il sito è su `https://TUO-USERNAME.github.io/rosa/`
