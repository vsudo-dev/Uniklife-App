export type InteractiveLearningEmbed = {
  kind: "youtube" | "vimeo";
  id: string;
};

/**
 * Provider embeds normally own their controls, which makes the learning
 * experience look and behave differently from uploaded lessons. These two
 * providers expose stable JavaScript player APIs, so the app can render one
 * consistent native control surface over both.
 */
export function interactiveLearningEmbed(
  url: string,
): InteractiveLearningEmbed | null {
  const youtube = url.match(
    /(?:youtube\.com\/(?:embed\/|shorts\/)|youtu\.be\/|[?&]v=)([A-Za-z0-9_-]{6,})/i,
  )?.[1];
  if (youtube) return { kind: "youtube", id: youtube };

  const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/i)?.[1];
  if (vimeo) return { kind: "vimeo", id: vimeo };

  return null;
}

function documentShell(script: string) {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
    <style>
      * { box-sizing: border-box; }
      html, body, #player { width: 100%; height: 100%; margin: 0; overflow: hidden; background: #000; }
      iframe { width: 100% !important; height: 100% !important; border: 0; }
    </style>
  </head>
  <body>
    <div id="player"></div>
    <script>
      (function () {
        var bridge = window.ReactNativeWebView;
        function send(message) {
          if (bridge) bridge.postMessage(JSON.stringify(message));
        }
        window.addEventListener("error", function (event) {
          send({ type: "error", message: event.message || "Embedded player error" });
        });
        ${script}
      })();
    </script>
  </body>
</html>`;
}

function youtubeDocument(id: string) {
  const videoId = JSON.stringify(id);
  return documentShell(`
    var player = null;
    var lastPlaying = false;

    function snapshot(type) {
      if (!player || !player.getCurrentTime) return;
      var state = player.getPlayerState();
      lastPlaying = state === 1;
      send({
        type: type || "state",
        time: Number(player.getCurrentTime()) || 0,
        duration: Number(player.getDuration()) || 0,
        playing: lastPlaying,
        buffering: state === 3,
        rate: Number(player.getPlaybackRate()) || 1,
        muted: !!player.isMuted()
      });
    }

    window.__ubCommand = function (name, value) {
      if (!player) return;
      try {
        if (name === "play") player.playVideo();
        else if (name === "pause") player.pauseVideo();
        else if (name === "seek") player.seekTo(Number(value) || 0, true);
        else if (name === "speed") player.setPlaybackRate(Number(value) || 1);
        else if (name === "mute") {
          if (value) player.mute();
          else player.unMute();
        }
        setTimeout(function () { snapshot("state"); }, 80);
      } catch (error) {
        send({ type: "error", message: String(error && error.message || error) });
      }
    };

    window.onYouTubeIframeAPIReady = function () {
      player = new YT.Player("player", {
        videoId: ${videoId},
        width: "100%",
        height: "100%",
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          playsinline: 1,
          rel: 0,
          modestbranding: 1
        },
        events: {
          onReady: function () {
            snapshot("ready");
            setInterval(function () { snapshot("state"); }, 250);
          },
          onStateChange: function (event) {
            if (event.data === 0) send({ type: "ended" });
            snapshot("state");
          },
          onError: function (event) {
            send({ type: "error", message: "YouTube error " + event.data });
          }
        }
      });
    };

    var api = document.createElement("script");
    api.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(api);
  `);
}

function vimeoDocument(id: string) {
  const videoId = Number(id);
  return documentShell(`
    var player = null;
    var current = { time: 0, duration: 0, playing: false, buffering: true, rate: 1, muted: false };

    function snapshot(type) {
      send({
        type: type || "state",
        time: current.time,
        duration: current.duration,
        playing: current.playing,
        buffering: current.buffering,
        rate: current.rate,
        muted: current.muted
      });
    }

    window.__ubCommand = function (name, value) {
      if (!player) return;
      var operation;
      if (name === "play") operation = player.play();
      else if (name === "pause") operation = player.pause();
      else if (name === "seek") operation = player.setCurrentTime(Number(value) || 0);
      else if (name === "speed") operation = player.setPlaybackRate(Number(value) || 1);
      else if (name === "mute") operation = player.setMuted(!!value);
      if (operation && operation.catch) {
        operation.catch(function (error) {
          send({ type: "error", message: String(error && error.message || error) });
        });
      }
    };

    var api = document.createElement("script");
    api.src = "https://player.vimeo.com/api/player.js";
    api.onload = function () {
      player = new Vimeo.Player("player", {
        id: ${videoId},
        autoplay: true,
        controls: false,
        title: false,
        byline: false,
        portrait: false,
        playsinline: true,
        dnt: true
      });
      player.ready().then(function () {
        current.buffering = false;
        return Promise.all([
          player.getCurrentTime(),
          player.getDuration(),
          player.getPlaybackRate(),
          player.getMuted()
        ]);
      }).then(function (values) {
        current.time = Number(values[0]) || 0;
        current.duration = Number(values[1]) || 0;
        current.rate = Number(values[2]) || 1;
        current.muted = !!values[3];
        snapshot("ready");
      }).catch(function (error) {
        send({ type: "error", message: String(error && error.message || error) });
      });
      player.on("timeupdate", function (data) {
        current.time = Number(data.seconds) || 0;
        current.duration = Number(data.duration) || 0;
        snapshot("state");
      });
      player.on("play", function () { current.playing = true; snapshot("state"); });
      player.on("pause", function () { current.playing = false; snapshot("state"); });
      player.on("bufferstart", function () { current.buffering = true; snapshot("state"); });
      player.on("bufferend", function () { current.buffering = false; snapshot("state"); });
      player.on("playbackratechange", function (data) {
        current.rate = Number(data.playbackRate) || 1;
        snapshot("state");
      });
      player.on("volumechange", function (data) {
        current.muted = !!data.muted;
        snapshot("state");
      });
      player.on("ended", function () {
        current.playing = false;
        send({ type: "ended" });
      });
    };
    document.head.appendChild(api);
  `);
}

export function learningEmbedDocument(embed: InteractiveLearningEmbed): string {
  return embed.kind === "youtube"
    ? youtubeDocument(embed.id)
    : vimeoDocument(embed.id);
}
