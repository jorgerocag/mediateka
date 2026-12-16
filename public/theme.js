// Apply the saved scheme before the first paint.
const savedTheme=localStorage.getItem('theme')
if(savedTheme==='light'||savedTheme==='dark')document.documentElement.style.colorScheme=savedTheme
