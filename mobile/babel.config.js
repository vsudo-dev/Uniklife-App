module.exports = function (api) {
  api.cache(true);
  return {
    presets: ["babel-preset-expo"],
    // Must be listed last — required for Reanimated / worklets (blank screen without it)
    plugins: ["react-native-reanimated/plugin"],
  };
};
