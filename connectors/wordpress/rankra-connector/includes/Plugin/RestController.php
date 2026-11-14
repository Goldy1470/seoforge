<?php
declare(strict_types=1);

namespace Rankra\Plugin;

use Rankra\Allowlist;
use Rankra\Journal;
use Rankra\Signing;
use Rankra\Adapters\AdapterFactory;
use Rankra\BuilderDetect;
use WP_REST_Request;
use WP_REST_Server;

final class RestController
{
    private string $secret;
    private Journal $journal;
    /** @var callable(string):bool */
    private $nonceSeen;
    private static array $usedNonces = [];

    public function __construct(string $secret, ?Journal $journal = null, ?callable $nonceSeen = null)
    {
        $this->secret = $secret;
        $this->journal = $journal ?? new Journal();
        $this->nonceSeen = $nonceSeen ?? static function (string $nonce): bool {
            if (isset(self::$usedNonces[$nonce])) {
                return true;
            }
            self::$usedNonces[$nonce] = time();
            return false;
        };
    }

    public function register(): void
    {
        register_rest_route('rankra/v1', '/invoke', [
            'methods' => WP_REST_Server::CREATABLE,
            'callback' => [$this, 'handle'],
            'permission_callback' => '__return_true',
        ]);
    }

    public function handle(WP_REST_Request $request)
    {
        $ts = (int) $request->get_header('x-rankra-timestamp');
        $nonce = (string) $request->get_header('x-rankra-nonce');
        $sig = (string) $request->get_header('x-rankra-signature');
        $body = $request->get_body() ?? '';
        $path = '/wp-json/rankra/v1/invoke';
        if (!Signing::verify($this->secret, $ts, $nonce, 'POST', $path, $body, $sig)) {
            return new \WP_Error('rankra_auth', 'Invalid signature', ['status' => 401]);
        }
        if (($this->nonceSeen)($nonce)) {
            return new \WP_Error('rankra_replay', 'Replay detected', ['status' => 403]);
        }
        $payload = json_decode($body, true);
        if (!is_array($payload) || empty($payload['operation'])) {
            return new \WP_Error('rankra_bad_request', 'Missing operation', ['status' => 400]);
        }
        $op = (string) $payload['operation'];
        if (!Allowlist::isAllowed($op)) {
            return new \WP_Error('rankra_forbidden', 'Operation not allowed', ['status' => 403]);
        }
        return $this->dispatch($op, $payload);
    }

    private function dispatch(string $op, array $payload)
    {
        switch ($op) {
            case 'health':
                return ['ok' => true, 'version' => RANKRA_CONNECTOR_VERSION];
            case 'detect':
                return ['platform' => 'wordpress', 'adapters' => AdapterFactory::detect($payload['meta'] ?? [])->name()];
            case 'revert':
                $id = (string) ($payload['changeId'] ?? '');
                $before = $this->journal->revert($id);
                if ($before === null) {
                    return new \WP_Error('rankra_not_found', 'Unknown change', ['status' => 404]);
                }
                return ['changeId' => $id, 'status' => 'reverted', 'snapshot' => $before];
            default:
                return ['operation' => $op, 'status' => 'accepted'];
        }
    }
}
