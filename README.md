# Peggy Lab
Swipe to slice Peggy. Both cut pieces remain as independently moving fragments, then their missing side grows back from the cut edge, creating two full-size Peggys. Every clone is the same size; there is no fixed clone-count cap. Use Grab to pick up and throw a character, Toss Peggy to launch the crowd, and Reset lab to start again.
Clones share the original cropped sprite asset. The wardrobe uses your supplied clothing art and player-created custom clothing.

Current base art: Peggy(1).png, original canvas 1134 × 1500; cropped to bounds (47,100)–(1087,1342) for rendering. Future transparent clothing should use the original canvas and registration.

Outfit 1: imported exact user artwork with logo, transparent layer on original canvas; crop bounds (143,434)–(991,1158). Outfit selection applies to the shared sprite, so clones retain the same clothing during regeneration.
Performance: same-size clones have no fixed count cap. Large crowds automatically reduce graphical workload, cache stationary clones, and combine the drawing of near-identical overlapping poses only; physics/hit testing retains every clone. Eco mode is available for additional rendering savings.

Custom Clothing studio: select Custom clothing from the outfits bar. Draw on a transparent 1134 × 1500 layer over the registered Peggy guide. Pencil and eraser use pointer events with pressure-sensitive pen input; Pen only ignores non-pen drawing events. The bucket tool fills enclosed clothing areas and protects the transparent outside background. Undo/redo, brush size/color, guide visibility, clear, and PNG export are provided. Save & wear preserves one custom outfit in device-local IndexedDB (local storage fallback) and immediately rebuilds the shared outfit composite used by regrowth and cloning. The playground pauses while the studio is open. Delete outfit clears the saved custom outfit and drawing data after confirmation, without deleting the original outfit. No custom art is sent to a server.

## Run locally
Serve the game files with a static web server (for example, run `python -m http.server 8000` in the game directory, then open `http://localhost:8000`). Opening the HTML directly from disk may be restricted by the browser’s canvas security policy. All JavaScript, styles and character assets are included; no build step or dependencies are required. For GitHub Pages, select the main branch and root folder as the publishing source.
