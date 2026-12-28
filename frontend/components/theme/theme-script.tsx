// Script en línea que aplica el tema ANTES del primer pintado (evita el
// parpadeo claro→oscuro). Debe mantenerse en sincronía con theme-provider.tsx.
export const THEME_KEY = "smartenergy-theme";

const code = `(function(){try{
var p=localStorage.getItem("${THEME_KEY}");
var d=p==="dark"||((p===null||p==="system")&&matchMedia("(prefers-color-scheme: dark)").matches);
document.documentElement.classList.toggle("dark",d);
}catch(e){}})();`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}
