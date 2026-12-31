
import type {
  QobuzProvider,
  QobuzStream,
  QobuzTrack,
  Quality,
} from '../types.js';

const SEARCH_URL = 'https://archive.org/advancedsearch.php';
const METADATA_URL = 'https://archive.org/metadata/';
const DOWNLOAD_URL = 'https://archive.org/download/';

interface ArchiveSearchResult {
  response?: {
    docs?: Array<{
      identifier?: string;
      title?: string;
      creator?: string | string[];
    }>;
  };
}

interface ArchiveMetadata {
  metadata?: {
    identifier?: string;
    title?: string;
    creator?: string | string[];
    licenseurl?: string;
    runtime?: string;
  };
  files?: Array<{
    name?: string;
    format?: string;
    size?: string;
  }>;
}

function creators(value?: string | string[]): string | undefined {
  if (Array.isArray(value)) return value.join(', ');
  return value;
}

function allowedLicense(url?: string): boolean {
  if (!url) return false;

  const license = url.toLowerCase();

  return (
    license.includes('creativecommons.org/licenses/') ||
    license.includes('creativecommons.org/publicdomain/') ||
    license.includes('creativecommons.org/zero/')
  );
}

function flacFile(metadata: ArchiveMetadata) {
  return metadata.files?.find(file =>
    file.name?.toLowerCase().endsWith('.flac') &&
    file.format?.toLowerCase().includes('flac')
  );
}

export class InternetArchiveProvider implements QobuzProvider {
  async search(
    query: string,
    _quality: Quality,
    _atmos: string,
  ): Promise<QobuzTrack[]> {
    const terms = query
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map(term => `"${term}"`)
      .join(' AND ');

    if (!terms) return [];

    const params = new URLSearchParams({
      q: `mediatype:audio AND (${terms})`,
      fl: 'identifier,title,creator',
      rows: '25',
      page: '1',
      output: 'json',
    });

    const response = await fetch(`${SEARCH_URL}?${params}`);

    if (!response.ok) {
      throw new Error(`Internet Archive search failed: ${response.status}`);
    }

    const result = await response.json() as ArchiveSearchResult;
    const documents = result.response?.docs ?? [];

    const tracks = await Promise.all(
      documents.map(async document => {
        if (!document.identifier) return null;

        try {
          const metadataResponse = await fetch(
            `${METADATA_URL}${encodeURIComponent(document.identifier)}`
          );

          if (!metadataResponse.ok) return null;

          const metadata = await metadataResponse.json() as ArchiveMetadata;
          const file = flacFile(metadata);

          if (!file || !allowedLicense(metadata.metadata?.licenseurl)) {
            return null;
          }

          return {
            upstreamId: `${document.identifier}::${file.name}`,
            title: metadata.metadata?.title ?? document.title ?? 'Unknown title',
            artist: creators(metadata.metadata?.creator) ??
              creators(document.creator),
            album: 'Internet Archive',
            format: 'flac',
            audioQuality: 'LOSSLESS',
            artworkURL:
              `https://archive.org/services/img/${encodeURIComponent(document.identifier)}`,
          } satisfies QobuzTrack;
        } catch {
          return null;
        }
      })
    );

    return tracks.filter(
      (track): track is QobuzTrack => track !== null
    );
  }

  async getStream(
    trackId: string,
    _quality: Quality,
    _atmos: string,
  ): Promise<QobuzStream | null> {
    const separator = trackId.indexOf('::');

    if (separator <= 0) return null;

    const identifier = trackId.slice(0, separator);
    const filename = trackId.slice(separator + 2);

    if (!identifier || !filename || !filename.toLowerCase().endsWith('.flac')) {
      return null;
    }

    const response = await fetch(
      `${METADATA_URL}${encodeURIComponent(identifier)}`
    );

    if (!response.ok) return null;

    const metadata = await response.json() as ArchiveMetadata;
    const file = metadata.files?.find(item => item.name === filename);

    if (
      !file ||
      !file.format?.toLowerCase().includes('flac') ||
      !allowedLicense(metadata.metadata?.licenseurl)
    ) {
      return null;
    }

    return {
      url: `${DOWNLOAD_URL}${encodeURIComponent(identifier)}/${filename
        .split('/')
        .map(encodeURIComponent)
        .join('/')}`,
      format: 'flac',
      quality: 'LOSSLESS',
      codec: 'flac',
      container: 'flac',
      manifest: 'none',
      encrypted: false,
    };
  }
}
