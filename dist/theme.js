// Applies the saved theme before first paint. Kept external so the page works under a strict CSP.
try { var t = localStorage.getItem('mika-theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch (e) { /* storage blocked */ }
