// Plugin to configure webpack aliases for @hs-src
const path = require('path');
const projectRoot = path.resolve(__dirname, '../..');

function pluginWebpackAliases(context) {
  return {
    name: 'webpack-aliases',
    configureWebpack(config, isServer) {
      return {
        resolve: {
          alias: {
            ...config.resolve?.alias,
            '@hs-src': path.resolve(projectRoot, process.env.HOSANNA_UI_SOURCE_ROOT ?? '..', 'src'),
          },
        },
      };
    },
  };
}

module.exports = pluginWebpackAliases;
