import { createApp } from './app';
import { config } from './config';
import { startJobReaper } from './services/jobStore.service';
import { logger } from './utils/logger';

const app = createApp();
startJobReaper();

app.listen(config.port, () => {
  logger.info(`GrowEasy CSV importer backend listening on port ${config.port}`, {
    aiProvider: config.aiProvider,
    aiModel: config.aiModel,
  });
});
