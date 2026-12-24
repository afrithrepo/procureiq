import { createApiApp } from '../_app.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

const app = createApiApp();

export default function handler(req, res) {
  req.url = '/api/quotations/evaluate';
  return app(req, res);
}
