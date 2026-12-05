# Run on an authenticated disposable host display, e.g. xvfb-run -a perl tests/linux/review-display.t /usr/bin/Xephyr
use strict;
use warnings;
use File::Temp qw(tempdir);
use FindBin qw($Bin);
use Test::More;
use Time::HiRes qw(sleep);
use X11::Protocol;
use X11::Auth;
use Sys::Hostname qw(hostname);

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
chmod 0600, $authority or die $!;
# With an empty cookie database, starting the server would fall back to host access.
# /bin/false substitutes for Xephyr here and keeps the negative check off the desktop.
system 'perl', "$Bin/../../scripts/linux-review-display.pl", '/bin/false', $display, $authority;
is($? >> 8, 2, 'launcher rejects missing authentication before starting a server');
open my $random, '<:raw', '/dev/urandom' or die $!;
read($random, my $cookie, 16) == 16 or die "Could not allocate test cookie";
close $random;
open my $auth, '|-', 'xauth', '-q', '-f', $authority or die $!;
print {$auth} "add $display . ", unpack('H*', $cookie), "\n";
close $auth or die "Could not initialise test authority";

# Xwayland can issue the same local host credential for all display numbers.
# Give just the child a private copy in that format; keep the test client on its original connection.
my ($host_num) = $ENV{DISPLAY} =~ /:(\d+)(?:\.\d+)?$/;
my $host_auth = X11::Auth->new;
my ($host_type, $host_cookie) = $host_auth->get_by_host('localhost', 'Local', $host_num);
die "Use an authenticated disposable Xvfb host" unless ($host_type // '') eq 'MIT-MAGIC-COOKIE-1';
my $session_auth = "$authority.host";
open my $session, '>:raw', $session_auth or die $!;
chmod 0600, $session_auth or die $!;
print {$session} pack('n', 256), map { pack('n/a*', $_) } (hostname(), '', $host_type, $host_cookie);
close $session or die $!;

my $server = fork // die $!;
if ($server == 0) { $ENV{XAUTHORITY} = $session_auth; exec 'perl', "$Bin/../../scripts/linux-review-display.pl", $xephyr, $display, $authority or die $!; }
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
my $inner = wait_until(sub {
    return unless -S "/tmp/.X11-unix/X$number";
    return eval { X11::Protocol->new($display) };
}) or BAIL_OUT('The inner display did not accept authenticated connections');
my ($size_hints) = $host->GetProperty($outer, $host->atom('WM_NORMAL_HINTS'), $host->atom('WM_SIZE_HINTS'), 0, 18, 0);
my @hints = unpack('L*', $size_hints);
is_deeply([@hints[5, 6]], [620, 480], 'host publishes the supported minimum size');
my $window = $inner->new_rsrc;
$inner->CreateWindow($window, $inner->root, 'InputOutput', 'CopyFromParent', 'CopyFromParent', 0, 0, 400, 300, 0);
$inner->ChangeProperty($window, $inner->atom('WM_CLASS'), $inner->atom('STRING'), 8, 'Replace', "researchos\0researchos\0");
my $wm_protocols = $inner->atom('WM_PROTOCOLS');
my $wm_delete = $inner->atom('WM_DELETE_WINDOW');
$inner->ChangeProperty($window, $wm_protocols, $inner->atom('ATOM'), 32, 'Replace', pack('L', $wm_delete));
$inner->{event_handler} = 'queue';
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

# The desktop portal's GTK file chooser can be taller than the private display.
my $picker = $inner->new_rsrc;
$inner->CreateWindow($picker, $inner->root, 'InputOutput', 'CopyFromParent', 'CopyFromParent', 112, 70, 1096, 843, 0);
$inner->ChangeProperty($picker, $inner->atom('_NET_WM_WINDOW_TYPE'), $inner->atom('ATOM'), 32,
    'Replace', pack('L', $inner->atom('_NET_WM_WINDOW_TYPE_DIALOG')));
$inner->MapWindow($picker);
$inner->flush;
ok(wait_until(sub {
    my %g = $inner->GetGeometry($picker);
    return $g{x} == 112 && $g{y} == 0 && $g{width} == 1096 && $g{height} == 800;
}), 'the native picker keeps its width and its action buttons fit the display');

$host->ConfigureWindow($outer, width => 800, height => 600);
$host->flush;
ok(wait_until(sub {
    my %g = $inner->GetGeometry($picker);
    return $g{x} == 0 && $g{y} == 0 && $g{width} == 800 && $g{height} == 600;
}), 'shrinking the private display keeps the open picker usable');
$inner->DestroyWindow($picker);
$inner->flush;
my %after_picker = $host->GetWindowAttributes($outer);
is($after_picker{map_state}, 'Viewable', 'closing a picker leaves the owner desktop open');

my $host_delete = $host->atom('WM_DELETE_WINDOW');
my $host_protocols = $host->atom('WM_PROTOCOLS');
my ($property) = $host->GetProperty($outer, $host_protocols, $host->atom('ATOM'), 0, 64, 0);
ok(grep({ $_ == $host_delete } unpack('L*', $property)), 'outer window supports graceful close')
    or BAIL_OUT('The desktop would kill the display when the user closes the window');

for (1..2) {
    $host->SendEvent($outer, 0, 0, $host->pack_event(name => 'ClientMessage', format => 32,
        window => $outer, type => $host_protocols, data => pack('L5', $host_delete, 0, 0, 0, 0)));
    $host->flush;
    ok(wait_until(sub {
        $inner->GetInputFocus; # A round trip also queues incoming events.
        while (my %event = $inner->dequeue_event) {
            return 1 if $event{name} eq 'ClientMessage' && $event{window} == $window
                && $event{type} == $wm_protocols && unpack('L', $event{data}) == $wm_delete;
        }
        return;
    }), 'inner app receives the actual close request');
    my %state = $host->GetWindowAttributes($outer);
    is($state{map_state}, 'Viewable', 'the app can veto the close');
}
$inner->DestroyWindow($window);
$inner->flush;
ok(wait_until(sub { my %a = $host->GetWindowAttributes($outer); return $a{map_state} eq 'Unmapped' }),
    'outer window closes after the app accepts');
done_testing();
