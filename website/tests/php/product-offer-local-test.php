<?php
declare(strict_types=1);
require_once __DIR__.'/../../product-offer-hosting/_internal/product-offers.php';
use function Carmaja\ProductOffers\readLocalOffer;

$checks = 0;
function verifyLocal(bool $ok): void {
    global $checks;
    ++$checks;
    if (!$ok) throw new RuntimeException("Local reader assertion $checks failed.");
}
$id = '11111111-1111-4111-8111-111111111111';
$public = ['productId'=>$id,'priceMinor'=>1234,'currency'=>'eur','available'=>true,'availableQuantity'=>3];
$packet = json_encode($public, JSON_THROW_ON_ERROR);
$calls = 0;
$run = static function (array $command) use (&$calls, $packet, $id): array {
    ++$calls;
    verifyLocal($command === ['/usr/bin/timeout','--foreground','--signal=KILL','1.5s',
        '/usr/bin/php8.4','-d','display_errors=0','-d','log_errors=0','/home/www/carmaja-private-shop/product-offer-reader.php',$id]);
    return [0,$packet];
};
verifyLocal((array)readLocalOffer($id,$run) === $public);
foreach (['',$id."\n",'../'.$id,$id.';id'] as $bad) {
    try { readLocalOffer($bad,$run); verifyLocal(false); }
    catch (RuntimeException $error) { verifyLocal($error->getMessage()==='Invalid product.'); }
}
verifyLocal($calls===1);
foreach ([[124,$packet],[137,$packet],[1,''],[0,''],[0,'{'],[0,$packet.str_repeat(' ',1025)],
    [0,str_replace($id,strrev($id),$packet)],[0,str_replace('eur','usd',$packet)],[0,str_replace(':3}',':0}',$packet)]] as $reply) {
    $rejected = false;
    try { readLocalOffer($id,static fn()=>$reply); } catch (Throwable) { $rejected = true; }
    verifyLocal($rejected);
}

// Exercise the real child process with a fake private runtime only.
$tmp = sys_get_temp_dir().'/cmj-private-price-'.bin2hex(random_bytes(8));
$reader = $tmp.'/product-offer-reader.php';
mkdir($tmp.'/program',0700,true);
try {
    copy(__DIR__.'/../../product-offer-private/product-offer-reader.php',$reader);
    file_put_contents($tmp.'/program/commerce-bootstrap.php','');
    file_put_contents($tmp.'/program/shop-checkout.php','');
    file_put_contents($tmp.'/program/bootstrap.php', <<<'PHP'
<?php
if (!defined('CARMAJA_BOOTSTRAP_NO_RUN')) throw new Exception('Router enabled');
function carmaja_bootstrap_load_config(): array {
    return ['environment'=>getenv('CASE_NAME')==='test'?'test':'production',
        'commerceRequireTls'=>getenv('CASE_NAME')!=='notls',
        'inventoryCartEnabled'=>getenv('CASE_NAME')!=='inactive',
        'shopWebsiteOrigin'=>'https://www.carmaja-perlen.de'];
}
function carmaja_shop_checkout_enabled(array $c): bool { return getenv('CASE_NAME')!=='closed'; }
function carmaja_bootstrap_commerce(array $c): object { return new CarmajaCartCommerce(); }
class CarmajaCartCommerce {
    function loadOfferBatch(array $ids,bool $enabled): array {
        if (count($ids)!==1 || getenv('CASE_NAME')==='db') throw new Exception('PRIVATE');
        if (getenv('CASE_NAME')==='noise') echo 'PRIVATE';
        if (getenv('CASE_NAME')==='slow') sleep(6);
        $row = ['productId'=>$ids[0],'priceMinor'=>1234,'currency'=>'eur',
            'available'=>$enabled,'availableQuantity'=>3,'extra'=>'PRIVATE'];
        return getenv('CASE_NAME')==='duplicate'?[$row,$row]:[$row];
    }
}
PHP);
    foreach (['open','closed','test','notls','inactive','db','noise','duplicate','bad-id','slow'] as $case) {
        if ($case==='slow' && !is_executable('/usr/bin/timeout')) continue;
        $command = [PHP_BINARY,'-n',$reader,$case==='bad-id'?'-invalid':$id];
        if ($case==='slow') $command = array_merge(['/usr/bin/timeout','--foreground','--signal=KILL','1.5s'],$command);
        $proc=proc_open($command,[1=>['pipe','w'],2=>['pipe','w']],$pipes,$tmp,['CASE_NAME'=>$case]);
        $out=stream_get_contents($pipes[1]); fclose($pipes[1]);
        $err=stream_get_contents($pipes[2]); fclose($pipes[2]);
        $status=proc_close($proc);
        verifyLocal($err==='');
        if ($case==='open'||$case==='closed') {
            $expected=$public;
            $expected['available']=$case==='open';
            verifyLocal($status===0 && json_decode($out,true)===$expected);
        } else {
            verifyLocal($status!==0 && $out==='');
        }
    }
} finally {
    foreach (['bootstrap.php','commerce-bootstrap.php','shop-checkout.php'] as $file) {
        if (is_file($tmp.'/program/'.$file)) unlink($tmp.'/program/'.$file);
    }
    if (is_file($reader)) unlink($reader);
    rmdir($tmp.'/program'); rmdir($tmp);
}
echo "Local live offer: $checks checks passed.\n";
