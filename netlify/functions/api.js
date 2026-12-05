const serverless = require('../../backend/node_modules/serverless-http');
const { app, connectDB } = require('../../backend/server');

const handler = serverless(app);

module.exports.handler = async (event, context) => {
  context.callbackWaitsForEmptyEventLoop = false;
  if (event.path && event.path.startsWith('/.netlify/functions/api')) {
    event.path = '/api' + event.path.slice('/.netlify/functions/api'.length);
  }
  await connectDB();
  return handler(event, context);
};
