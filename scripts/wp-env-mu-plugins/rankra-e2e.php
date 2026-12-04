<?php
/** Plugin Name: Rankra E2E fixture controls */
// Keep the fixture page schema-free until the agent writes its generated JSON-LD.
add_filter('wpseo_json_ld_output', '__return_false');
