module.exports = ({ config }) => {
  if (process.env.APP_VARIANT !== 'development') return config;

  return {
    ...config,
    name: `${config.name} Dev`,
    scheme: 'preceptoria-dev',
    extra: { ...config.extra, usbApiUrl: process.env.USB_API_URL },
    android: { ...config.android, package: `${config.android.package}.dev` },
  };
};
