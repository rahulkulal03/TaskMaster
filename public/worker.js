let timerId = null;

self.addEventListener('message', function(e) {
  if (e.data && e.data.command === 'start') {
    if (timerId !== null) {
      self.clearInterval(timerId);
    }
    timerId = self.setInterval(function() {
      self.postMessage('tick');
    }, 2000);
  } else if (e.data && e.data.command === 'stop') {
    if (timerId !== null) {
      self.clearInterval(timerId);
      timerId = null;
    }
  }
});
