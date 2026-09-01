// Entry point local e futuro start command do Railway para Metrics.
process.env.WORKER_TYPE = 'metrics';

import('./worker');
