<?php

function isAllowedKasOrigin(string $origin, string $host, string $scheme): bool
{
    $productionHost = 'port-9000-testphp-ma6q5cjy22737d6f.sel4.cloudtype.app';
    $sameOrigin = $origin !== '' && hash_equals($scheme . '://' . $host, $origin);
    $productionOrigin = $host === $productionHost && $origin === 'https://' . $productionHost;
    $localOrigin = $host === '127.0.0.1:8000' &&
        in_array($origin, ['http://127.0.0.1:5500', 'http://localhost:5500'], true);

    return $sameOrigin || $productionOrigin || $localOrigin;
}

function loadKasEnvironment(): void
{
    $envFile = getenv('SOLAPI_KAS_ENV_FILE');
    if ($envFile === false || $envFile === '') {
        $profile = getenv('USERPROFILE');
        $localFile = $profile ? $profile . DIRECTORY_SEPARATOR . '.solapi-kas' . DIRECTORY_SEPARATOR . '.env' : '';
        $envFile = PHP_OS_FAMILY === 'Windows' && in_array(PHP_SAPI, ['cli', 'cli-server'], true) && is_file($localFile)
            ? $localFile : '';
    }
    if ($envFile !== '') {
        $resolved = realpath($envFile);
        if ($resolved === false || !is_file($resolved) || !is_readable($resolved)) {
            throw new RuntimeException('Cannot read SOLAPI_KAS_ENV_FILE');
        }
        $filePath = str_replace('\\', '/', $resolved);
        foreach ([dirname(__DIR__, 2), $_SERVER['DOCUMENT_ROOT'] ?? ''] as $directory) {
            $root = realpath($directory);
            if ($root === false) {
                continue;
            }
            $root = rtrim(str_replace('\\', '/', $root), '/') . '/';
            $path = $filePath;
            if (PHP_OS_FAMILY === 'Windows') {
                $root = strtolower($root);
                $path = strtolower($path);
            }
            if (strncmp($path, $root, strlen($root)) === 0) {
                throw new RuntimeException('Environment file must be outside the repository and web root');
            }
        }
        $autoload = dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'vendor' . DIRECTORY_SEPARATOR . 'autoload.php';
        if (!is_file($autoload)) {
            throw new RuntimeException('Composer dependencies are required to read the environment file');
        }
        require_once $autoload;
        $localSettings = Dotenv\Dotenv::createArrayBacked(dirname($resolved), basename($resolved))->load();
        foreach (['SOLAPI_KAS_API_KEY', 'solapistage', 'flowapistage'] as $name) {
            if (getenv($name) === false && array_key_exists($name, $localSettings)) {
                if (!putenv($name . '=' . $localSettings[$name])) {
                    throw new RuntimeException('Cannot load environment variable: ' . $name);
                }
            }
        }
    }
}