import path from 'node:path';

import { Global, type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';

import { CLOCK, type Clock } from '#/common/clock';
import { APP_CONFIG, type AppConfig } from '#/config';
import { BlobStorage } from '#/storage/blob-storage';
import { DiskStorage } from '#/storage/disk-storage';
import { FILE_STORAGE, type FileStorage } from '#/storage/file-storage';
import { DiskStorageOnly, UploadsController } from '#/storage/uploads.controller';

/**
 * @param config - The app's configuration, which names at most one storage.
 * @param clock - The time.
 * @returns The storage, or null when none is configured.
 */
function createStorage(config: AppConfig, clock: Clock): FileStorage | null {
	if (config.blobStore !== null) return new BlobStorage(config.blobStore);
	if (config.fileStorageDir === undefined) return null;
	return new DiskStorage({
		authSecret: config.authSecret,
		clock,
		folder: path.resolve(config.fileStorageDir),
	});
}

// Global, so that later feature modules can inject `FILE_STORAGE`. `APP_CONFIG` and `CLOCK` come
// from their global modules.
@Global()
@Module({
	controllers: [UploadsController],
	exports: [FILE_STORAGE],
	providers: [
		{
			inject: [APP_CONFIG, CLOCK],
			provide: FILE_STORAGE,
			useFactory: createStorage,
		},
	],
})
export class StorageModule implements NestModule {
	public configure(consumer: MiddlewareConsumer): void {
		consumer.apply(DiskStorageOnly).forRoutes(UploadsController);
	}
}
