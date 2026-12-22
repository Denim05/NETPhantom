"""Five curated PhantomSim benchmark scenario presets (NP-ARCH-08 §5, SIM-007).

Contains strictly the 5 approved presets — no extra invented presets:
1. healthy-baseline-lan
2. dns-resolver-outage
3. wan-gateway-congestion
4. intermittent-access-loss
5. cascading-core-outage
"""

from __future__ import annotations

from app.simulation.models import (
    FaultSpec,
    PresetDefinition,
    TopologyGraphDTO,
    TopologyLinkDTO,
    TopologyNodeDTO,
)


def _healthy_baseline_lan() -> PresetDefinition:
    topology = TopologyGraphDTO(
        name="Healthy Baseline LAN",
        description=(
            "2 Endpoints -> Access Router -> Core Router -> DNS + App Server (control baseline)."
        ),
        default_seed=42,
        nodes=(
            TopologyNodeDTO(
                node_key="ep-1",
                label="Workstation 01",
                node_type="endpoint",
                ip_label="10.10.1.11",
                pos_x=60,
                pos_y=120,
                dns_node_key="dns-primary",
                target_server_keys=("srv-app-1",),
                traffic_demand_mbps=18.0,
                config={"hardware_profile": "NP-3D-WS-01"},
            ),
            TopologyNodeDTO(
                node_key="ep-2",
                label="Laptop 02",
                node_type="endpoint",
                ip_label="10.10.1.12",
                pos_x=60,
                pos_y=280,
                dns_node_key="dns-primary",
                target_server_keys=("srv-app-1",),
                traffic_demand_mbps=14.0,
                config={"hardware_profile": "NP-3D-LAP-01"},
            ),
            TopologyNodeDTO(
                node_key="rtr-access",
                label="Access Router",
                node_type="router",
                ip_label="10.10.1.1",
                pos_x=300,
                pos_y=200,
                base_latency_ms=1.2,
                is_gateway=True,
                config={"hardware_profile": "NP-3D-SW-01"},
            ),
            TopologyNodeDTO(
                node_key="rtr-core",
                label="Core Router",
                node_type="router",
                ip_label="10.10.0.1",
                pos_x=540,
                pos_y=200,
                base_latency_ms=1.5,
                config={"hardware_profile": "NP-3D-RTR-01"},
            ),
            TopologyNodeDTO(
                node_key="dns-primary",
                label="Primary DNS",
                node_type="dns_service",
                ip_label="10.10.0.53",
                pos_x=780,
                pos_y=120,
                base_latency_ms=4.0,
                config={"hardware_profile": "NP-3D-GW-01"},
            ),
            TopologyNodeDTO(
                node_key="srv-app-1",
                label="App Server 01",
                node_type="server",
                ip_label="10.10.0.100",
                pos_x=780,
                pos_y=280,
                base_latency_ms=3.5,
                config={"hardware_profile": "NP-3D-SRV-01"},
            ),
        ),
        links=(
            TopologyLinkDTO(
                link_key="lk-ep1-acc",
                source_node_key="ep-1",
                target_node_key="rtr-access",
                bandwidth_mbps=1000.0,
                base_latency_ms=1.5,
                base_jitter_ms=0.3,
            ),
            TopologyLinkDTO(
                link_key="lk-ep2-acc",
                source_node_key="ep-2",
                target_node_key="rtr-access",
                bandwidth_mbps=1000.0,
                base_latency_ms=1.8,
                base_jitter_ms=0.4,
            ),
            TopologyLinkDTO(
                link_key="lk-acc-core",
                source_node_key="rtr-access",
                target_node_key="rtr-core",
                bandwidth_mbps=1000.0,
                base_latency_ms=2.5,
                base_jitter_ms=0.4,
            ),
            TopologyLinkDTO(
                link_key="lk-core-dns",
                source_node_key="rtr-core",
                target_node_key="dns-primary",
                bandwidth_mbps=1000.0,
                base_latency_ms=2.0,
                base_jitter_ms=0.3,
            ),
            TopologyLinkDTO(
                link_key="lk-core-srv",
                source_node_key="rtr-core",
                target_node_key="srv-app-1",
                bandwidth_mbps=1000.0,
                base_latency_ms=3.0,
                base_jitter_ms=0.5,
            ),
        ),
    )
    return PresetDefinition(
        preset_key="healthy-baseline-lan",
        name=topology.name,
        description=topology.description,
        default_seed=42,
        topology=topology,
        default_fault=None,
        expected_behavior_summary=(
            "All links remain UP (<10% utilization), DNS returns NOERROR (~9-11 ms), "
            "and endpoints stay healthy with 0% packet loss and 0 connection failures."
        ),
    )


def _dns_resolver_outage() -> PresetDefinition:
    topology = TopologyGraphDTO(
        name="DNS Resolver Outage",
        description=(
            "3 Endpoints -> Office Router -> Primary DNS + Web/DB Servers with DNS TIMEOUT."
        ),
        default_seed=101,
        nodes=(
            TopologyNodeDTO(
                node_key="ep-1",
                label="Endpoint 01",
                node_type="endpoint",
                ip_label="10.20.1.11",
                pos_x=60,
                pos_y=80,
                dns_node_key="dns-primary",
                target_server_keys=("srv-web", "srv-db"),
                traffic_demand_mbps=12.0,
                config={"hardware_profile": "NP-3D-WS-01"},
            ),
            TopologyNodeDTO(
                node_key="ep-2",
                label="Endpoint 02",
                node_type="endpoint",
                ip_label="10.20.1.12",
                pos_x=60,
                pos_y=200,
                dns_node_key="dns-primary",
                target_server_keys=("srv-web",),
                traffic_demand_mbps=10.0,
                config={"hardware_profile": "NP-3D-LAP-01"},
            ),
            TopologyNodeDTO(
                node_key="ep-3",
                label="Endpoint 03",
                node_type="endpoint",
                ip_label="10.20.1.13",
                pos_x=60,
                pos_y=320,
                dns_node_key="dns-primary",
                target_server_keys=("srv-web",),
                traffic_demand_mbps=10.0,
                config={"hardware_profile": "NP-3D-WS-01"},
            ),
            TopologyNodeDTO(
                node_key="rtr-office",
                label="Office Router",
                node_type="router",
                ip_label="10.20.1.1",
                pos_x=340,
                pos_y=200,
                base_latency_ms=1.5,
                is_gateway=True,
                config={"hardware_profile": "NP-3D-RTR-01"},
            ),
            TopologyNodeDTO(
                node_key="dns-primary",
                label="Primary DNS",
                node_type="dns_service",
                ip_label="10.20.0.53",
                pos_x=640,
                pos_y=80,
                base_latency_ms=4.5,
                config={"hardware_profile": "NP-3D-GW-01"},
            ),
            TopologyNodeDTO(
                node_key="srv-web",
                label="Web Server",
                node_type="server",
                ip_label="10.20.0.80",
                pos_x=640,
                pos_y=200,
                base_latency_ms=3.0,
                config={"hardware_profile": "NP-3D-SRV-01"},
            ),
            TopologyNodeDTO(
                node_key="srv-db",
                label="Database Server",
                node_type="server",
                ip_label="10.20.0.90",
                pos_x=640,
                pos_y=320,
                base_latency_ms=4.0,
                config={"hardware_profile": "NP-3D-RACK-01"},
            ),
        ),
        links=(
            TopologyLinkDTO(
                link_key="lk-ep1-off",
                source_node_key="ep-1",
                target_node_key="rtr-office",
                bandwidth_mbps=1000.0,
                base_latency_ms=1.5,
            ),
            TopologyLinkDTO(
                link_key="lk-ep2-off",
                source_node_key="ep-2",
                target_node_key="rtr-office",
                bandwidth_mbps=1000.0,
                base_latency_ms=1.7,
            ),
            TopologyLinkDTO(
                link_key="lk-ep3-off",
                source_node_key="ep-3",
                target_node_key="rtr-office",
                bandwidth_mbps=1000.0,
                base_latency_ms=1.6,
            ),
            TopologyLinkDTO(
                link_key="lk-off-dns",
                source_node_key="rtr-office",
                target_node_key="dns-primary",
                bandwidth_mbps=1000.0,
                base_latency_ms=2.2,
            ),
            TopologyLinkDTO(
                link_key="lk-off-web",
                source_node_key="rtr-office",
                target_node_key="srv-web",
                bandwidth_mbps=1000.0,
                base_latency_ms=3.0,
            ),
            TopologyLinkDTO(
                link_key="lk-off-db",
                source_node_key="rtr-office",
                target_node_key="srv-db",
                bandwidth_mbps=1000.0,
                base_latency_ms=3.4,
            ),
        ),
    )
    return PresetDefinition(
        preset_key="dns-resolver-outage",
        name=topology.name,
        description=topology.description,
        default_seed=101,
        topology=topology,
        default_fault=FaultSpec(
            fault_id="preset-dns-timeout",
            fault_type="DNS_FAILURE",
            target_node_key="dns-primary",
            parameters={"mode": "TIMEOUT", "failure_rate_pct": 100.0, "added_delay_ms": 0.0},
        ),
        expected_behavior_summary=(
            "All 3 endpoints observe dns_rcode=TIMEOUT, dns_rtt_ms=null, and elevated "
            "connection_failures while gateway_rtt_ms and link loss remain healthy."
        ),
    )


def _wan_gateway_congestion() -> PresetDefinition:
    topology = TopologyGraphDTO(
        name="WAN Gateway Congestion",
        description="3 Endpoints -> Edge Gateway -> Congested WAN Link -> Cloud Server + DNS.",
        default_seed=202,
        nodes=(
            TopologyNodeDTO(
                node_key="ep-1",
                label="Branch Client 01",
                node_type="endpoint",
                ip_label="10.30.1.11",
                pos_x=60,
                pos_y=80,
                dns_node_key="dns-cloud",
                target_server_keys=("srv-cloud",),
                traffic_demand_mbps=20.0,
                config={"hardware_profile": "NP-3D-WS-01"},
            ),
            TopologyNodeDTO(
                node_key="ep-2",
                label="Branch Client 02",
                node_type="endpoint",
                ip_label="10.30.1.12",
                pos_x=60,
                pos_y=200,
                dns_node_key="dns-cloud",
                target_server_keys=("srv-cloud",),
                traffic_demand_mbps=20.0,
                config={"hardware_profile": "NP-3D-LAP-01"},
            ),
            TopologyNodeDTO(
                node_key="ep-3",
                label="Branch Client 03",
                node_type="endpoint",
                ip_label="10.30.1.13",
                pos_x=60,
                pos_y=320,
                dns_node_key="dns-cloud",
                target_server_keys=("srv-cloud",),
                traffic_demand_mbps=18.0,
                config={"hardware_profile": "NP-3D-WS-01"},
            ),
            TopologyNodeDTO(
                node_key="rtr-edge",
                label="Edge Gateway",
                node_type="router",
                ip_label="10.30.1.1",
                pos_x=310,
                pos_y=200,
                base_latency_ms=1.8,
                is_gateway=True,
                config={"hardware_profile": "NP-3D-GW-01"},
            ),
            TopologyNodeDTO(
                node_key="rtr-wan",
                label="WAN Transit Router",
                node_type="router",
                ip_label="172.16.0.1",
                pos_x=540,
                pos_y=200,
                base_latency_ms=4.0,
                config={"hardware_profile": "NP-3D-FW-01"},
            ),
            TopologyNodeDTO(
                node_key="srv-cloud",
                label="Cloud App Server",
                node_type="server",
                ip_label="198.51.100.10",
                pos_x=780,
                pos_y=140,
                base_latency_ms=6.0,
                config={"hardware_profile": "NP-3D-SRV-01"},
            ),
            TopologyNodeDTO(
                node_key="dns-cloud",
                label="Cloud DNS",
                node_type="dns_service",
                ip_label="198.51.100.53",
                pos_x=780,
                pos_y=280,
                base_latency_ms=5.0,
                config={"hardware_profile": "NP-3D-RTR-01"},
            ),
        ),
        links=(
            TopologyLinkDTO(
                link_key="lk-ep1-edge",
                source_node_key="ep-1",
                target_node_key="rtr-edge",
                bandwidth_mbps=1000.0,
                base_latency_ms=1.4,
            ),
            TopologyLinkDTO(
                link_key="lk-ep2-edge",
                source_node_key="ep-2",
                target_node_key="rtr-edge",
                bandwidth_mbps=1000.0,
                base_latency_ms=1.5,
            ),
            TopologyLinkDTO(
                link_key="lk-ep3-edge",
                source_node_key="ep-3",
                target_node_key="rtr-edge",
                bandwidth_mbps=1000.0,
                base_latency_ms=1.6,
            ),
            TopologyLinkDTO(
                link_key="lk-edge-wan",
                source_node_key="rtr-edge",
                target_node_key="rtr-wan",
                bandwidth_mbps=100.0,
                base_latency_ms=12.0,
                base_jitter_ms=1.5,
            ),
            TopologyLinkDTO(
                link_key="lk-wan-srv",
                source_node_key="rtr-wan",
                target_node_key="srv-cloud",
                bandwidth_mbps=1000.0,
                base_latency_ms=5.0,
            ),
            TopologyLinkDTO(
                link_key="lk-wan-dns",
                source_node_key="rtr-wan",
                target_node_key="dns-cloud",
                bandwidth_mbps=1000.0,
                base_latency_ms=4.5,
            ),
        ),
    )
    return PresetDefinition(
        preset_key="wan-gateway-congestion",
        name=topology.name,
        description=topology.description,
        default_seed=202,
        topology=topology,
        default_fault=FaultSpec(
            fault_id="preset-wan-congestion",
            fault_type="LINK_CONGESTION",
            target_link_key="lk-edge-wan",
            parameters={"traffic_load_multiplier": 1.45, "queue_buffer_ms": 220.0},
        ),
        expected_behavior_summary=(
            "lk-edge-wan saturates (>98% utilization), introducing ~220 ms queueing delay, "
            "elevated jitter, and tail-drop packet loss across all 3 branch endpoints."
        ),
    )


def _intermittent_access_loss() -> PresetDefinition:
    topology = TopologyGraphDTO(
        name="Intermittent Access Loss",
        description=(
            "2 Endpoints -> Wi-Fi AP Router -> Core Router -> App Server + DNS "
            "(28% bursty loss)."
        ),
        default_seed=303,
        nodes=(
            TopologyNodeDTO(
                node_key="ep-1",
                label="Wireless Laptop 01",
                node_type="endpoint",
                ip_label="10.40.1.21",
                pos_x=60,
                pos_y=120,
                dns_node_key="dns-core",
                target_server_keys=("srv-app",),
                traffic_demand_mbps=15.0,
                config={"hardware_profile": "NP-3D-LAP-01"},
            ),
            TopologyNodeDTO(
                node_key="ep-2",
                label="IoT Sensor 02",
                node_type="endpoint",
                ip_label="10.40.1.22",
                pos_x=60,
                pos_y=280,
                dns_node_key="dns-core",
                target_server_keys=("srv-app",),
                traffic_demand_mbps=8.0,
                config={"hardware_profile": "NP-3D-IOT-01"},
            ),
            TopologyNodeDTO(
                node_key="rtr-ap",
                label="Wi-Fi Access Point",
                node_type="router",
                ip_label="10.40.1.1",
                pos_x=310,
                pos_y=200,
                base_latency_ms=2.0,
                is_gateway=True,
                config={"hardware_profile": "NP-3D-AP-01"},
            ),
            TopologyNodeDTO(
                node_key="rtr-core",
                label="Core Router",
                node_type="router",
                ip_label="10.40.0.1",
                pos_x=540,
                pos_y=200,
                base_latency_ms=1.5,
                config={"hardware_profile": "NP-3D-RTR-01"},
            ),
            TopologyNodeDTO(
                node_key="srv-app",
                label="App Server",
                node_type="server",
                ip_label="10.40.0.100",
                pos_x=780,
                pos_y=120,
                base_latency_ms=3.0,
                config={"hardware_profile": "NP-3D-SRV-01"},
            ),
            TopologyNodeDTO(
                node_key="dns-core",
                label="Core DNS",
                node_type="dns_service",
                ip_label="10.40.0.53",
                pos_x=780,
                pos_y=280,
                base_latency_ms=3.5,
                config={"hardware_profile": "NP-3D-GW-01"},
            ),
        ),
        links=(
            TopologyLinkDTO(
                link_key="lk-ep1-ap",
                source_node_key="ep-1",
                target_node_key="rtr-ap",
                bandwidth_mbps=300.0,
                base_latency_ms=3.0,
                base_jitter_ms=0.8,
            ),
            TopologyLinkDTO(
                link_key="lk-ep2-ap",
                source_node_key="ep-2",
                target_node_key="rtr-ap",
                bandwidth_mbps=300.0,
                base_latency_ms=2.8,
                base_jitter_ms=0.6,
            ),
            TopologyLinkDTO(
                link_key="lk-ap-core",
                source_node_key="rtr-ap",
                target_node_key="rtr-core",
                bandwidth_mbps=1000.0,
                base_latency_ms=2.0,
            ),
            TopologyLinkDTO(
                link_key="lk-core-srv",
                source_node_key="rtr-core",
                target_node_key="srv-app",
                bandwidth_mbps=1000.0,
                base_latency_ms=2.5,
            ),
            TopologyLinkDTO(
                link_key="lk-core-dns",
                source_node_key="rtr-core",
                target_node_key="dns-core",
                bandwidth_mbps=1000.0,
                base_latency_ms=2.0,
            ),
        ),
    )
    return PresetDefinition(
        preset_key="intermittent-access-loss",
        name=topology.name,
        description=topology.description,
        default_seed=303,
        topology=topology,
        default_fault=FaultSpec(
            fault_id="preset-access-loss",
            fault_type="PACKET_LOSS",
            target_link_key="lk-ep1-ap",
            parameters={"loss_pct": 28.0, "bursty": True},
        ),
        expected_behavior_summary=(
            "ep-1 experiences bursty packet loss (~18-38%) on lk-ep1-ap with low link utilization "
            "(<15%), while ep-2 remains unaffected at 0% packet loss."
        ),
    )


def _cascading_core_outage() -> PresetDefinition:
    topology = TopologyGraphDTO(
        name="Cascading Core Outage",
        description=(
            "4 Endpoints (2 subnets) -> 2 Access Routers -> Core Router -> Cloud Server + DNS."
        ),
        default_seed=404,
        nodes=(
            TopologyNodeDTO(
                node_key="ep-a1",
                label="Subnet A Host 1",
                node_type="endpoint",
                ip_label="10.50.1.11",
                pos_x=50,
                pos_y=60,
                dns_node_key="dns-cloud",
                target_server_keys=("srv-cloud",),
                traffic_demand_mbps=14.0,
                config={"hardware_profile": "NP-3D-WS-01"},
            ),
            TopologyNodeDTO(
                node_key="ep-a2",
                label="Subnet A Host 2",
                node_type="endpoint",
                ip_label="10.50.1.12",
                pos_x=50,
                pos_y=150,
                dns_node_key="dns-cloud",
                target_server_keys=("srv-cloud",),
                traffic_demand_mbps=14.0,
                config={"hardware_profile": "NP-3D-LAP-01"},
            ),
            TopologyNodeDTO(
                node_key="ep-b1",
                label="Subnet B Host 1",
                node_type="endpoint",
                ip_label="10.50.2.11",
                pos_x=50,
                pos_y=270,
                dns_node_key="dns-cloud",
                target_server_keys=("srv-cloud",),
                traffic_demand_mbps=14.0,
                config={"hardware_profile": "NP-3D-WS-01"},
            ),
            TopologyNodeDTO(
                node_key="ep-b2",
                label="Subnet B Host 2",
                node_type="endpoint",
                ip_label="10.50.2.12",
                pos_x=50,
                pos_y=360,
                dns_node_key="dns-cloud",
                target_server_keys=("srv-cloud",),
                traffic_demand_mbps=14.0,
                config={"hardware_profile": "NP-3D-LAP-01"},
            ),
            TopologyNodeDTO(
                node_key="rtr-acc-a",
                label="Access Router A",
                node_type="router",
                ip_label="10.50.1.1",
                pos_x=290,
                pos_y=105,
                base_latency_ms=1.5,
                is_gateway=True,
                config={"hardware_profile": "NP-3D-SW-01"},
            ),
            TopologyNodeDTO(
                node_key="rtr-acc-b",
                label="Access Router B",
                node_type="router",
                ip_label="10.50.2.1",
                pos_x=290,
                pos_y=315,
                base_latency_ms=1.5,
                is_gateway=True,
                config={"hardware_profile": "NP-3D-SW-01"},
            ),
            TopologyNodeDTO(
                node_key="rtr-core",
                label="Core Choke Router",
                node_type="router",
                ip_label="10.50.0.1",
                pos_x=530,
                pos_y=210,
                base_latency_ms=2.0,
                config={"hardware_profile": "NP-3D-RTR-01"},
            ),
            TopologyNodeDTO(
                node_key="srv-cloud",
                label="Cloud Server",
                node_type="server",
                ip_label="198.51.100.20",
                pos_x=780,
                pos_y=130,
                base_latency_ms=5.0,
                config={"hardware_profile": "NP-3D-SRV-01"},
            ),
            TopologyNodeDTO(
                node_key="dns-cloud",
                label="Cloud DNS",
                node_type="dns_service",
                ip_label="198.51.100.53",
                pos_x=780,
                pos_y=290,
                base_latency_ms=4.5,
                config={"hardware_profile": "NP-3D-GW-01"},
            ),
        ),
        links=(
            TopologyLinkDTO(
                link_key="lk-a1-acca",
                source_node_key="ep-a1",
                target_node_key="rtr-acc-a",
                bandwidth_mbps=1000.0,
                base_latency_ms=1.2,
            ),
            TopologyLinkDTO(
                link_key="lk-a2-acca",
                source_node_key="ep-a2",
                target_node_key="rtr-acc-a",
                bandwidth_mbps=1000.0,
                base_latency_ms=1.3,
            ),
            TopologyLinkDTO(
                link_key="lk-b1-accb",
                source_node_key="ep-b1",
                target_node_key="rtr-acc-b",
                bandwidth_mbps=1000.0,
                base_latency_ms=1.2,
            ),
            TopologyLinkDTO(
                link_key="lk-b2-accb",
                source_node_key="ep-b2",
                target_node_key="rtr-acc-b",
                bandwidth_mbps=1000.0,
                base_latency_ms=1.3,
            ),
            TopologyLinkDTO(
                link_key="lk-acca-core",
                source_node_key="rtr-acc-a",
                target_node_key="rtr-core",
                bandwidth_mbps=1000.0,
                base_latency_ms=2.5,
            ),
            TopologyLinkDTO(
                link_key="lk-accb-core",
                source_node_key="rtr-acc-b",
                target_node_key="rtr-core",
                bandwidth_mbps=1000.0,
                base_latency_ms=2.5,
            ),
            TopologyLinkDTO(
                link_key="lk-core-srv",
                source_node_key="rtr-core",
                target_node_key="srv-cloud",
                bandwidth_mbps=1000.0,
                base_latency_ms=4.0,
            ),
            TopologyLinkDTO(
                link_key="lk-core-dns",
                source_node_key="rtr-core",
                target_node_key="dns-cloud",
                bandwidth_mbps=1000.0,
                base_latency_ms=3.5,
            ),
        ),
    )
    return PresetDefinition(
        preset_key="cascading-core-outage",
        name=topology.name,
        description=topology.description,
        default_seed=404,
        topology=topology,
        default_fault=FaultSpec(
            fault_id="preset-core-down",
            fault_type="CONNECTION_FAILURE",
            target_node_key="rtr-core",
            parameters={"hard_down": True},
        ),
        expected_behavior_summary=(
            "Taking rtr-core DOWN partitions all 4 endpoints across both subnets from Cloud Server "
            "and Cloud DNS (100% packet loss, internet_reachable=false) while local gateways "
            "remain reachable."
        ),
    )


_PRESET_BUILDERS = (
    _healthy_baseline_lan,
    _dns_resolver_outage,
    _wan_gateway_congestion,
    _intermittent_access_loss,
    _cascading_core_outage,
)


def list_curated_presets() -> tuple[PresetDefinition, ...]:
    """Return fresh immutable copies of the exact 5 approved benchmark presets."""
    return tuple(builder() for builder in _PRESET_BUILDERS)


def get_curated_preset(preset_key: str) -> PresetDefinition:
    """Fetch one of the 5 curated presets by key or raise KeyError."""
    for preset in list_curated_presets():
        if preset.preset_key == preset_key:
            return preset
    raise KeyError(f"Unknown simulation preset_key: {preset_key!r}")
