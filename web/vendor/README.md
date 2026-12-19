# Offline copies of libraries (optional)

By default `index.html` loads Cytoscape.js and GSAP from the jsDelivr CDN.
For a demo without internet, download these two files into this folder:

- https://cdn.jsdelivr.net/npm/cytoscape@3/dist/cytoscape.min.js
- https://cdn.jsdelivr.net/npm/gsap@3/dist/gsap.min.js

Then change the two `<script src=...>` paths in `web/index.html` to `vendor/cytoscape.min.js`
and `vendor/gsap.min.js`.
