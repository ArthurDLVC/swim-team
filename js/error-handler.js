window.onerror = function(msg, src, line, col, err){
  var el = document.getElementById("fatalError");
  if(el){
    el.style.display = "block";
    el.textContent = "ERROR: " + msg + "\nlínea " + line + ", columna " + col + (err && err.stack ? "\n" + err.stack.split("\n").slice(0,3).join("\n") : "");
  }
};
