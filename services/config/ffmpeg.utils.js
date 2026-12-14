'use-strict';

// camera.ui's deprecated-argument check expects a plain semantic version. Included FFmpeg builds may
// append a platform suffix, use an n-prefixed version, or report a git build instead.
export const normalizeFFmpegVersion = (version) => {
  if (typeof version !== 'string') {
    return version;
  }

  // Git builds are newer than the FFmpeg 5 change from -stimeout to -timeout.
  if (version.startsWith('N-')) {
    return '5.0.0';
  }

  return /^n?(\d+(?:\.\d+)*)(?=$|[+~-])/.exec(version)?.[1] ?? version;
};

export const redactFFmpegArguments = (arguments_) =>
  arguments_
    .flat(Number.POSITIVE_INFINITY)
    .map((argument) => String(argument).replace(/([a-z][\d+.a-z-]*:\/\/)[^\s/]*@/gi, '$1<redacted>@'));
