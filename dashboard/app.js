// Stage-one placeholder: render the top of the board and the methodology
// straight from window.RADAR_DATA so the pipeline is visible end to end.
(function () {
  var data = window.RADAR_DATA;
  if (!data) return;
  var meta = document.getElementById('meta');
  meta.textContent = data.board_size + ' protocols ranked · snapshot as of ' + data.as_of + ' · ' + data.watchlist_size + ' on the watchlist';
  var list = document.getElementById('board');
  data.protocols.slice(0, 25).forEach(function (p) {
    var li = document.createElement('li');
    li.textContent = p.name + ' — ';
    var span = document.createElement('span');
    span.className = 'value';
    span.textContent = '$' + p.implied_value_usd.toLocaleString('en-US');
    li.appendChild(span);
    list.appendChild(li);
  });
  var section = document.getElementById('methodology');
  var heading = document.createElement('h2');
  heading.textContent = 'How the board is built';
  section.appendChild(heading);
  ['model', 'value_potential', 'launch_signal', 'implied_formula', 'data_boundary'].forEach(function (key) {
    var para = document.createElement('p');
    para.textContent = data.methodology[key];
    section.appendChild(para);
  });
})();
