export const environment = {
  production: true,
  // The Câmara open-data API sends `Access-Control-Allow-Origin: *`,
  // so production calls it directly; no CORS proxy needed.
  camaraApiUrl: 'https://dadosabertos.camara.leg.br/api/v2',
};
