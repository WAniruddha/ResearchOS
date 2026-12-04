# Run on an authenticated disposable host display, e.g. xvfb-run -a perl tests/linux/review-display.t /usr/bin/Xephyr
use strict;
use warnings;
use File::Temp qw(tempdir);
use FindBin qw($Bin);
use Test::More;
use Time::HiRes qw(sleep);
use X11::Protocol;

my ($xephyr) = @ARGV;
die "Pass the Xephyr executable" unless $xephyr && -x $xephyr;
my $host = X11::Protocol->new();
my (undef, undef, @existing) = $host->QueryTree($host->root);
my %existing = map { $_ => 1 } @existing;
my ($number) = grep { !-e "/tmp/.X11-unix/X$_" && !-e "/tmp/.X$_-lock" } 193..292;
die "No free test display" unless defined $number;
my $display = ":$number";
my $authority = tempdir(CLEANUP => 1) . '/xauth';
open my $file, '>', $authority or die $!; close $file;
open my $random, '<:raw', '/dev/urandom' or die $!;
read($random, my $cookie, 16) == 16 or die "Could not allocate test cookie";
close $random;
open my $auth, '|-', 'xauth', '-q', '-f', $authority or die $!;
print {$auth} "add $display . ", unpack('H*', $cookie), "\n";
close $auth or die "Could not initialise test authority";

my $server = fork // die $!;
if ($server == 0) { exec 'bash', "$Bin/../../scripts/linux-review-display.sh", $xephyr, $display, $authority or die $!; }
END { if ($server) { kill 'TERM', $server; waitpid($server, 0); } }

sub wait_until {
    my ($get) = @_;
    for (1..100) { my $result = $get->(); return $result if $result; sleep .05; }
    return;
}
my $outer = wait_until(sub {
    my (undef, undef, @windows) = $host->QueryTree($host->root);
    for my $id (grep { !$existing{$_} } @windows) {
        my ($reply) = $host->robust_req('GetProperty', $id, $host->atom('WM_CLASS'), 'AnyPropertyType', 0, 64, 0);
        return $id if ref($reply) eq 'ARRAY' && $reply->[0] eq "researchos-r01\0Xephyr\0";
    }
    return;
}) or BAIL_OUT('The private review display did not open');
local $ENV{XAUTHORITY} = $authority;
my $inner = X11::Protocol->new($display);
my $window = $inner->new_rsrc;
$inner->CreateWindow($window, $inner->root, 'InputOutput', 'CopyFromParent', 'CopyFromParent', 0, 0, 400, 300, 0);
$inner->ChangeProperty($window, $inner->atom('WM_CLASS'), $inner->atom('STRING'), 8, 'Replace', "researchos\0researchos\0");
$inner->MapWindow($window);
$inner->flush;

for my $size ([1280, 800], [1853, 1011], [800, 600], [1280, 800]) {
    my ($w, $h) = @$size;
    $host->ConfigureWindow($outer, width => $w, height => $h);
    $host->flush;
    ok(wait_until(sub {
        my %g = $inner->GetGeometry($window);
        return $g{x} == 0 && $g{y} == 0 && $g{width} == $w && $g{height} == $h;
    }), "review client fills ${w}x${h}");
}
done_testing();
